import { randomBytes } from 'node:crypto';
import mongoose from 'mongoose';
import { HttpError } from '../errors.js';
import { Ball } from '../models/Ball.js';
import { Match, Team } from '../models/Match.js';
import { ChatMessage, InningsSummary, Prediction, PushSubscription } from '../models/index.js';
import { reopen, settle, voidPending } from './predictions.js';

const MAX_OVERS = 50;
const MAX_LIVE = 5; // keeps every live match fast on one server
const MAX_MATCHES = 50;
const SYNC_MS = 5000;
const ORDER = { live: 0, upcoming: 1, finished: 2 };

const matchFrom = (doc) => ({
  id: doc._id,
  name: `${doc.teams[0].name} vs ${doc.teams[1].name}`,
  maxOvers: doc.maxOvers,
  teams: doc.teams,
  batsFirst: doc.batsFirst ?? 0,
  loops: false,
});

function makeId(teams) {
  const slug = teams.map((t) => t.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 20) || 'team').join('-vs-');
  return `${slug}-${randomBytes(3).toString('hex')}`;
}

function readOvers(value) {
  if (!Number.isInteger(value) || value < 1 || value > MAX_OVERS) {
    throw new HttpError(400, `overs must be a whole number from 1 to ${MAX_OVERS}`);
  }
  return value;
}

function readFlag(value, name) {
  if (typeof value !== 'boolean') throw new HttpError(400, `${name} must be true or false`);
  return value;
}

function readBatsFirst(value) {
  if (value !== 0 && value !== 1) throw new HttpError(400, 'batsFirst must be 0 (first team) or 1 (second team)');
  return value;
}

async function readTeams(ids) {
  if (!ids.every((id) => typeof id === 'string' && mongoose.isValidObjectId(id))) throw new HttpError(400, 'Pick two teams');
  if (ids[0] === ids[1]) throw new HttpError(400, 'Pick two different teams');
  const found = await Promise.all(ids.map((id) => Team.findById(id).lean()));
  if (found.includes(null)) throw new HttpError(400, 'One of these teams no longer exists');
  const [a, b] = found;
  const shared = a.players.find((p) => b.players.some((q) => q.toLowerCase() === p.toLowerCase()));
  if (shared) throw new HttpError(400, `${shared} is in both teams`);
  // The last five players bowl, one over each in turn.
  return found.map(({ _id, name, players }) => ({ teamId: String(_id), name, players, bowlers: players.slice(6) }));
}

/**
 * Every match on this server: the demo, plus those made by the admin.
 * The database is the truth. Each server copies it with sync(), after a change and every few seconds.
 */
export class Matches {
  #entries = new Map();
  #queue = Promise.resolve();
  #leading = false;
  #closed = false;
  #timer = null;

  /**
   * `createEntry(match)` returns { simulator, commentator } for one match.
   * `scoringDone(id)` waits until the predictions of a match are scored.
   */
  constructor({ demo, hub, bus, createEntry, scoringDone }) {
    Object.assign(this, { demo, hub, bus, createEntry, scoringDone });
    this.#add(demo, { status: 'live', auto: true, chatOpen: true, undone: [] });
  }

  get(id) {
    return this.#entries.get(id);
  }

  #add(match, settings) {
    const entry = { match, ...this.createEntry(match), ...settings };
    this.#entries.set(match.id, entry);
    this.hub.addRoom(match.id);
    return entry;
  }

  /** Copies the matches from the database and starts or stops their simulators. */
  sync() {
    const next = this.#queue.then(() => (this.#closed ? undefined : this.#syncNow()));
    this.#queue = next.catch(() => {});
    return next;
  }

  async #syncNow() {
    const docs = await Match.find().lean();
    const seen = new Set([this.demo.id]);
    let changed = false;
    for (const doc of docs) {
      const settings = { chatOpen: doc.chatOpen };
      if (doc._id !== this.demo.id) {
        Object.assign(settings, {
          status: doc.status, auto: doc.auto, createdAt: doc.createdAt, startedAt: doc.startedAt, finishedAt: doc.finishedAt, undone: doc.undone ?? [],
        });
        seen.add(doc._id);
      }
      let entry = this.#entries.get(doc._id);
      const teamsKey = JSON.stringify([doc.teams, doc.maxOvers, doc.batsFirst]);
      if (doc._id !== this.demo.id && entry?.teamsKey !== teamsKey) {
        // New, or edited before its first ball.
        await entry?.simulator.stop();
        entry = this.#add(matchFrom(doc), { teamsKey });
        changed = true;
      }
      if (settings.undone && String(entry.undone) !== String(settings.undone)) {
        entry.simulator.reset();
        this.hub.forget(doc._id, settings.undone);
      }
      for (const [key, value] of Object.entries(settings)) {
        if (String(entry[key]) !== String(value)) changed = true;
        entry[key] = value;
      }
    }
    for (const [id, entry] of this.#entries) {
      if (seen.has(id)) continue;
      await entry.simulator.stop();
      this.#entries.delete(id);
      changed = true;
    }
    if (changed) this.hub.sendAll({ type: 'matches', matches: await this.list() });
    for (const id of this.hub.roomIds()) if (!seen.has(id)) this.hub.removeRoom(id);

    for (const entry of this.#entries.values()) {
      if (!this.#leading || entry.status !== 'live' || !entry.auto) await entry.simulator.stop();
      // The server may have stopped right after the last ball, before closing the match.
      else if (!entry.match.loops && (await entry.simulator.summary()).score.result) await this.#markFinished(entry.match.id);
      else entry.simulator.start();
    }
  }

  /** Tells the other servers, and updates this one. */
  async #changed() {
    this.bus.publish({ type: 'matches-changed' });
    await this.sync();
  }

  /** Also checks now and then, in case a message between servers was lost. */
  watch() {
    clearInterval(this.#timer);
    this.#timer = setInterval(() => this.sync().catch((err) => console.error('Match sync failed:', err.message)), SYNC_MS);
    this.#timer.unref();
  }

  async lead(leading) {
    this.#leading = leading;
    const { simulator } = this.get(this.demo.id);
    if (leading) simulator.start(); // the demo never waits for the database list
    await this.sync();
  }

  async close() {
    clearInterval(this.#timer);
    this.#closed = true;
    await this.#queue;
    for (const { simulator } of this.#entries.values()) await simulator.stop();
  }

  async #describe({ simulator, status, auto, chatOpen, undone, createdAt, startedAt, finishedAt, match }) {
    const summary = await simulator.summary();
    return {
      ...summary,
      ...(status === 'finished' && { nextOver: null, next: null }),
      status, auto, chatOpen, undone, batsFirst: match.batsFirst ?? 0, createdAt, startedAt, finishedAt,
      isDemo: match.loops,
    };
  }

  /** The demo first, then live, upcoming and finished matches, newest first. */
  async list() {
    const rows = await Promise.all([...this.#entries.values()].map((entry) => this.#describe(entry)));
    return rows.sort((a, b) => b.isDemo - a.isDemo || ORDER[a.status] - ORDER[b.status] || (b.createdAt ?? 0) - (a.createdAt ?? 0));
  }

  /** The entry of a match that is in the database, even if this server has not copied it yet. */
  async #entry(id) {
    if (!this.get(id)) await this.sync();
    if (!this.get(id)) throw new HttpError(404, 'Match not found');
    return this.get(id);
  }

  async #one(id) {
    return this.#describe(this.get(id));
  }

  /** An admin-made match, straight from the database. */
  async #find(id) {
    if (id === this.demo.id) throw new HttpError(409, 'The demo match always runs, so only its chat can be changed');
    const doc = await Match.findById(id).lean();
    if (!doc) throw new HttpError(404, 'Match not found');
    return doc;
  }

  async create(body) {
    const maxOvers = readOvers(body?.overs);
    const auto = readFlag(body.auto ?? true, 'auto');
    const batsFirst = readBatsFirst(body.batsFirst ?? 0);
    const teams = await readTeams([body.teamA, body.teamB]);
    if ((await Match.countDocuments({ _id: { $ne: this.demo.id } })) >= MAX_MATCHES) {
      throw new HttpError(409, `There can be at most ${MAX_MATCHES} matches. Delete an old one first.`);
    }
    const { _id } = await Match.create({ _id: makeId(teams), teams, batsFirst, maxOvers, auto });
    await this.#changed();
    return this.#one(_id);
  }

  async update(id, body = {}) {
    const change = {};
    if (body.chatOpen !== undefined) change.chatOpen = readFlag(body.chatOpen, 'chatOpen');
    if (body.auto !== undefined) change.auto = readFlag(body.auto, 'auto');
    if (body.overs !== undefined) change.maxOvers = readOvers(body.overs);
    if (body.teamA !== undefined || body.teamB !== undefined) change.teams = await readTeams([body.teamA, body.teamB]);
    if (body.batsFirst !== undefined) change.batsFirst = readBatsFirst(body.batsFirst);
    if (!Object.keys(change).length) throw new HttpError(400, 'Nothing to change');

    if (id === this.demo.id) {
      if (Object.keys(change).join() !== 'chatOpen') await this.#find(id); // throws the reason
      await Match.updateOne({ _id: id }, { $set: change, $setOnInsert: { status: 'live' } }, { upsert: true });
    } else {
      const doc = await this.#find(id);
      const rules = change.maxOvers || change.teams;
      if (doc.status === 'finished' && change.auto !== undefined) throw new HttpError(409, 'This match is over');
      const save = async () => {
        const { matchedCount } = await Match.updateOne({ _id: id, ...(rules && { status: 'upcoming' }) }, change);
        if (!matchedCount) throw new HttpError(409, 'Teams and overs can only be changed before the match starts');
      };
      if (change.batsFirst === undefined) await save();
      else await this.#beforeFirstBall(id, save);
      // An open pick may be for other teams now, or for an over that no longer exists.
      if (rules || (change.batsFirst ?? doc.batsFirst) !== doc.batsFirst) await Prediction.deleteMany({ matchId: id });
    }
    await this.#changed();
    return this.#one(id);
  }

  /** Runs `save` in the ball queue, so no ball can be added in between. */
  async #beforeFirstBall(id, save) {
    const { simulator } = await this.#entry(id);
    await simulator.exclusive(async () => {
      if (await Ball.exists({ matchId: id })) throw new HttpError(409, 'Who bats first can only be changed before the first ball');
      await save();
      simulator.reset(matchFrom(await Match.findById(id).lean()));
    });
  }

  async start(id, body) {
    const doc = await this.#find(id);
    const batsFirst = readBatsFirst(body?.batsFirst ?? doc.batsFirst);
    if ((await Match.countDocuments({ _id: { $ne: this.demo.id }, status: 'live' })) >= MAX_LIVE) {
      throw new HttpError(409, `At most ${MAX_LIVE} matches can be live at once. End one first.`);
    }
    const { matchedCount } = await Match.updateOne({ _id: id, status: 'upcoming' }, { status: 'live', batsFirst, startedAt: new Date() });
    if (!matchedCount) throw new HttpError(409, 'This match has already started');
    if (batsFirst !== doc.batsFirst) await Prediction.deleteMany({ matchId: id }); // picks were for the other team
    await this.#changed();
    return this.#one(id);
  }

  async #markFinished(id) {
    const { modifiedCount } = await Match.updateOne({ _id: id, status: 'live' }, { status: 'finished', finishedAt: new Date() });
    return modifiedCount === 1;
  }

  /** After the last ball. */
  async finish(id) {
    const { simulator } = this.get(id) ?? {};
    // In the ball queue: the admin may have taken the last ball back already.
    await simulator?.exclusive(async () => {
      const last = await Ball.findOne({ matchId: id }).sort({ seq: -1 }).lean();
      if (last?.matchComplete) await this.#markFinished(id);
    });
    await this.#changed();
  }

  /**
   * Takes back the last ball. `seq` is the ball the admin saw, so a second click can't take back another one.
   * Its seq is never used again, because fans' apps skip numbers they have already seen.
   */
  async undo(id, seq) {
    const doc = await this.#find(id);
    if (!Number.isInteger(seq)) throw new HttpError(400, 'seq must be the number of the last ball');
    if (doc.status === 'live' && doc.auto) throw new HttpError(409, 'Turn off automatic scoring first');
    const { simulator } = await this.#entry(id);
    await this.scoringDone(id);
    await simulator.exclusive(async () => {
      const last = await Ball.findOne({ matchId: id }).sort({ seq: -1 }).lean();
      if (!last) throw new HttpError(409, 'There is no ball to undo');
      if (last.seq !== seq) throw new HttpError(409, 'The last ball has changed. Check the score and try again.');
      // A match that ended by itself is live again. One that the admin ended stays ended.
      const open = { _id: id, status: last.matchComplete ? { $in: ['live', 'finished'] } : 'live' };
      const { matchedCount } = await Match.updateOne(open, {
        $addToSet: { undone: seq }, $set: { status: 'live', auto: false }, $unset: { finishedAt: 1 },
      });
      if (!matchedCount) throw new HttpError(409, 'This match was ended, so its balls can\'t be changed');
      await Ball.deleteOne({ matchId: id, seq });
      await reopen(last);
      if (last.inningsComplete) await InningsSummary.deleteOne({ matchId: id, game: last.game, innings: last.innings });
      simulator.reset();
    });
    await this.#changed();
    return this.#one(id);
  }

  /** The admin stops a match early. Overs that are not complete don't count for predictions. */
  async end(id) {
    await this.#find(id);
    const { simulator } = this.get(id) ?? {};
    // In the ball queue, so no ball can be added after this.
    const mark = () => this.#markFinished(id);
    if (!(await (simulator ? simulator.exclusive(mark) : mark()))) throw new HttpError(409, 'Only a live match can be ended');
    await this.#changed();
    await settle(id);
    await voidPending(id);
    return this.#one(id);
  }

  async remove(id) {
    await this.#find(id);
    const { deletedCount } = await Match.deleteOne({ _id: id, status: { $ne: 'live' } });
    if (!deletedCount) throw new HttpError(409, 'End the match before deleting it');
    await this.#changed();
    for (const model of [Ball, Prediction, ChatMessage, InningsSummary, PushSubscription]) await model.deleteMany({ matchId: id });
  }
}
