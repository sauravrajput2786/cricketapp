import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { Ball } from '../src/models/Ball.js';
import { ChatMessage, Prediction } from '../src/models/index.js';
import { User } from '../src/models/User.js';
import { seedTeams } from '../src/services/teams.js';
import { buildCentre, connect, range, setup } from './helpers.js';

let ctx;
let admin;
let teams;
beforeAll(async () => {
  ctx = await setup({ intervalMs: 5 });
  await seedTeams();
  admin = await ctx.fan('Admin');
  await User.updateOne({ _id: admin.id }, { role: 'admin' });
  teams = (await call('get', 'teams').expect(200)).body.teams;
});
afterAll(() => ctx?.close());

const call = (method, path, body, user = admin) => ctx.api()[method](`/api/admin/${path}`).set(user?.headers ?? {}).send(body);
const fanPost = (id, path, user, body) => ctx.api().post(`/api/matches/${id}/${path}`).set(user.headers).send(body);
const players = (prefix) => range(1, 11).map((n) => `${prefix} ${String.fromCharCode(64 + n)}`);
const newMatch = async (body) =>
  (await call('post', 'matches', { teamA: teams[0].id, teamB: teams[1].id, overs: 1, auto: false, ...body }).expect(201)).body.match;
const publicMatch = async (id) => (await ctx.api().get('/api/matches')).body.matches.find((m) => m.id === id);
const liveMatch = async (body) => {
  const { id } = await newMatch(body);
  return (await call('post', `matches/${id}/start`).expect(200)).body.match;
};
const discard = async (id) => {
  await call('post', `matches/${id}/end`);
  await call('delete', `matches/${id}`).expect(200);
};

describe('admin access', () => {
  it('is closed to visitors and fans', async () => {
    const fan = await ctx.fan();
    const routes = [
      ['get', 'overview'], ['get', 'matches'], ['post', 'matches'], ['patch', 'matches/demo'], ['post', 'matches/demo/ball'],
      ['delete', 'matches/demo'], ['get', 'teams'], ['post', 'teams'], ['get', 'chat'], ['delete', 'matches/demo/chat'],
      ['get', 'users'], ['patch', `users/${fan.id}`], ['delete', `users/${fan.id}`], ['get', 'blocked'], ['put', `users/${fan.id}/chat-block`],
    ];
    for (const [method, path] of routes) {
      await call(method, path, {}, null).expect(401);
      await call(method, path, {}, fan).expect(403);
    }
    expect((await call('get', 'overview').expect(200)).body).toMatchObject({ messages: 0, blocked: 0 });
  });
});

describe('teams', () => {
  it('can be added, changed and deleted', async () => {
    const { body } = await call('post', 'teams', { name: ' India ', players: players('Ind') }).expect(201);
    expect(body.team).toMatchObject({ name: 'India' });
    await call('post', 'teams', { name: 'INDIA', players: players('Ind') }).expect(409);
    await call('post', 'teams', { name: 'Short', players: players('S').slice(1) }).expect(400);
    await call('post', 'teams', { name: 'Twins', players: Array(11).fill('Same') }).expect(400);
    await call('post', 'teams', { name: { $ne: 1 }, players: players('S') }).expect(400);
    const changed = await call('put', `teams/${body.team.id}`, { name: 'India A', players: players('New') }).expect(200);
    expect(changed.body.team).toMatchObject({ name: 'India A', players: players('New') });
    await call('delete', `teams/${body.team.id}`).expect(200);
    await call('delete', `teams/${body.team.id}`).expect(404);
    await call('delete', 'teams/nope').expect(404);
  });
});

describe('matches', () => {
  it('checks teams and overs', async () => {
    const good = { teamA: teams[0].id, teamB: teams[1].id, overs: 5 };
    for (const bad of [{ overs: 0 }, { overs: 51 }, { overs: '5' }, { teamB: teams[0].id }, { teamA: 'x' }, { teamA: { $ne: 1 } }, { auto: 'no' }]) {
      await call('post', 'matches', { ...good, ...bad }).expect(400);
    }
  });

  it('are changed before the start only', async () => {
    const { id, maxOvers } = await newMatch({ overs: 2 });
    expect(maxOvers).toBe(2);
    await call('patch', `matches/${id}`, { overs: 3, teamA: teams[1].id, teamB: teams[0].id }).expect(200);
    expect(await publicMatch(id)).toMatchObject({ status: 'upcoming', maxOvers: 3, teamA: teams[1].name, isDemo: false });
    await call('post', `matches/${id}/ball`, { type: 'run', runs: 1 }).expect(409);
    await call('post', `matches/${id}/end`).expect(409);
    await call('post', `matches/${id}/start`).expect(200);
    await call('post', `matches/${id}/start`).expect(409);
    await call('patch', `matches/${id}`, { overs: 4 }).expect(409);
    await call('delete', `matches/${id}`).expect(409);
    await discard(id);
    await ctx.api().get(`/api/matches/${id}/balls`).expect(404);
  });

  it('are scored ball by ball by the admin, live for fans, until the result', async () => {
    const { id } = await liveMatch();
    const fan = await ctx.fan();
    const watcher = await connect(ctx.port, `matchId=${id}&since=0`);
    const demo = await connect(ctx.port, 'matchId=demo');
    const ball = (type, runs) => call('post', `matches/${id}/ball`, { type, runs });
    await ball('six').expect(400);
    await ball('run', 7).expect(400);
    await ball('run', 6).expect(201);
    await fanPost(id, 'predictions', fan, { innings: 2, over: 0, bucket: '0-5' }).expect(201);
    for (let i = 0; i < 5; i += 1) await ball('run', 0).expect(201);
    expect((await ball('run', 4)).body.ball).toMatchObject({ innings: 2, nextOver: null });
    await fanPost(id, 'predictions', fan, { innings: 2, over: 0, bucket: '0-5' }).expect(409);
    const last = (await ball('wide', 2).expect(201)).body.ball;
    expect(last).toMatchObject({ matchComplete: true, score: { runs: 7, target: 7, result: `${teams[1].name} won by 10 wickets` } });
    await ball('run', 1).expect(409);
    await vi.waitFor(async () => expect(await publicMatch(id)).toMatchObject({ status: 'finished', nextOver: null }));
    await ctx.idle();
    const board = await ctx.api().get(`/api/matches/${id}/leaderboard`);
    expect(board.body.leaderboard).toMatchObject([{ userId: fan.id, points: 3 }]);
    expect(watcher.seqs()).toEqual(range(1, 8));
    expect(demo.seqs()).toEqual([]);
    expect(watcher.messages.filter((m) => m.type === 'matches').at(-1).matches.find((m) => m.id === id).status).toBe('finished');
    watcher.ws.close();
    demo.ws.close();
    await discard(id);
    expect(await Ball.countDocuments({ matchId: id })).toBe(0);
  });

  it('plays by itself, can be paused, and stops at the result', async () => {
    await ctx.matches.lead(true);
    const { id } = await liveMatch({ auto: true, overs: 20 });
    const count = () => Ball.countDocuments({ matchId: id });
    await vi.waitFor(async () => expect(await count()).toBeGreaterThan(5));
    await call('patch', `matches/${id}`, { auto: false }).expect(200);
    const paused = await count();
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(await count()).toBe(paused);
    await call('patch', `matches/${id}`, { auto: true }).expect(200);
    await vi.waitFor(async () => expect((await publicMatch(id)).status).toBe('finished'), { timeout: 15_000 });
    const total = await count();
    await ctx.matches.lead(false);
    expect(await count()).toBe(total);
    await discard(id);
  }, 20_000);

  it('can be ended early, which cancels open predictions', async () => {
    const { id } = await liveMatch({ overs: 3 });
    const fan = await ctx.fan();
    await call('post', `matches/${id}/ball`, { type: 'run', runs: 1 }).expect(201);
    await fanPost(id, 'predictions', fan, { innings: 1, over: 1, bucket: '0-5' }).expect(201);
    expect((await call('post', `matches/${id}/end`).expect(200)).body.match).toMatchObject({ status: 'finished', score: { result: null } });
    expect(await Prediction.findOne({ matchId: id }).lean()).toMatchObject({ status: 'void' });
    await call('post', `matches/${id}/ball`, { type: 'run', runs: 1 }).expect(409);
    await discard(id);
  });

  it('are picked up by a second server, and after a restart', async () => {
    const { id } = await liveMatch({ overs: 2 });
    await call('post', `matches/${id}/ball`, { type: 'run', runs: 4 }).expect(201);
    const other = buildCentre();
    await other.matches.sync();
    expect((await other.matches.list()).find((m) => m.id === id)).toMatchObject({ status: 'live', score: { runs: 4 } });
    await discard(id);
    await other.matches.sync();
    expect(other.matches.get(id)).toBeUndefined();
    await other.close();
  });

  it('let the admin pick who bats first, until the first ball', async () => {
    const { id } = await newMatch({ batsFirst: 1 });
    const batting = async () => (await publicMatch(id)).score.team;
    expect(await batting()).toBe(teams[1].name);
    const fan = await ctx.fan();
    await fanPost(id, 'predictions', fan, { innings: 1, over: 0, bucket: '0-5' }).expect(201);
    await call('post', `matches/${id}/start`, { batsFirst: 2 }).expect(400);
    await call('post', `matches/${id}/start`, { batsFirst: 0 }).expect(200);
    expect(await batting()).toBe(teams[0].name);
    expect(await Prediction.countDocuments({ matchId: id })).toBe(0); // it was for the other team
    await call('patch', `matches/${id}`, { batsFirst: 1 }).expect(200);
    const { ball } = (await call('post', `matches/${id}/ball`, { type: 'run', runs: 1 }).expect(201)).body;
    expect(ball.battingTeam).toBe(teams[1].name);
    await call('patch', `matches/${id}`, { batsFirst: 0 }).expect(409);
    await call('post', `matches/${id}/undo`, { seq: ball.seq }).expect(200);
    await call('patch', `matches/${id}`, { batsFirst: 0 }).expect(200);
    expect(await batting()).toBe(teams[0].name);
    await discard(id);
  });

  it('let the admin pick the bowler, but not for two overs in a row', async () => {
    const { id } = await liveMatch({ overs: 3 });
    const bowlers = teams[1].players;
    const ball = (bowler, body = { type: 'run', runs: 0 }) => call('post', `matches/${id}/ball`, { ...body, bowler });
    const next = async () => (await publicMatch(id)).next;
    expect(await next()).toMatchObject({ striker: teams[0].players[0], bowler: bowlers[6], resting: null });
    await ball(teams[0].players[0]).expect(409);
    await ball(5).expect(400);
    await ball(bowlers[7], { type: 'wide', runs: 0 }).expect(201);
    expect((await ball()).body.ball.bowler).toBe(bowlers[7]); // stays on for the over
    for (let i = 0; i < 5; i += 1) await ball().expect(201);
    expect(await next()).toMatchObject({ bowler: bowlers[8], resting: bowlers[7] });
    expect((await ball(bowlers[7]).expect(409)).body.error).toMatch(/last over/);
    await ball(bowlers[0]).expect(201);
    const restarted = buildCentre();
    await restarted.matches.sync();
    expect((await restarted.matches.list()).find((m) => m.id === id).next).toEqual(await next());
    await restarted.close();
    await discard(id);
  });

  it('let the admin pick batters and the kind of wicket, and remember them', async () => {
    const { id } = await liveMatch({ overs: 5 });
    const names = teams[0].players;
    const ball = (body) => call('post', `matches/${id}/ball`, { type: 'run', runs: 0, ...body });
    await ball({ striker: names[4], nonStriker: names[3] }).expect(201);
    await ball({ striker: names[0] }).expect(409);
    await ball({ striker: { $ne: 1 } }).expect(400);
    await ball({ type: 'wicket', kind: 'magic' }).expect(400);
    const out = (await ball({ type: 'wicket', kind: 'runout', runs: 2, out: 'nonStriker' }).expect(201)).body.ball;
    expect(out).toMatchObject({ playerOut: names[3], wicketKind: 'runout', runs: 2 });
    await ball({ striker: names[4], nonStriker: names[9] }).expect(201);
    await ball({ type: 'wicket', kind: 'caught' }).expect(201);
    const [card] = (await ctx.api().get(`/api/matches/${id}/scorecard`)).body.innings;
    expect(card.batting.map((b) => [b.name, b.runs, b.howOut])).toEqual([
      [names[4], 2, `caught, b ${out.bowler}`], [names[3], 0, 'run out'], [names[9], 0, undefined],
    ]);
    expect(card.bowling[0].wickets).toBe(1); // not for the run out
    const { next } = await publicMatch(id);
    expect(next).toMatchObject({ striker: names[0], nonStriker: names[9], settled: [names[9]] });
    const restarted = buildCentre();
    await restarted.matches.sync();
    expect((await restarted.matches.list()).find((m) => m.id === id).next).toEqual(next);
    await restarted.close();
    await discard(id);
  });

  it('take back the last ball everywhere', async () => {
    const { id } = await liveMatch({ overs: 2 });
    const fan = await ctx.fan();
    const watcher = await connect(ctx.port, `matchId=${id}&since=0`);
    const ball = async (runs, type = 'run') => (await call('post', `matches/${id}/ball`, { type, runs }).expect(201)).body.ball;
    const undo = (seq) => call('post', `matches/${id}/undo`, { seq });
    await undo(1).expect(409);
    await fanPost(id, 'predictions', fan, { innings: 1, over: 0, bucket: '0-5' }).expect(201);
    for (let i = 0; i < 5; i += 1) await ball(0);
    const wrong = await ball(6); // ends the over
    await ctx.idle();
    expect(await Prediction.findOne({ matchId: id }).lean()).toMatchObject({ status: 'scored', points: 3 });
    await undo().expect(400);
    await undo(wrong.seq - 1).expect(409);
    const clicks = await Promise.all([undo(wrong.seq), undo(wrong.seq)]);
    expect(clicks.map((r) => r.status).sort()).toEqual([200, 409]);
    expect(await publicMatch(id)).toMatchObject({ score: { runs: 0, overs: '0.5' }, undone: [wrong.seq], nextOver: { over: 1 } });
    expect(await Prediction.findOne({ matchId: id }).lean()).toMatchObject({ status: 'pending', points: 0 });
    const right = await ball(4);
    expect(right).toMatchObject({ seq: wrong.seq + 1, score: { runs: 4, overs: '1.0' } }); // a new number, so apps show it
    await ctx.idle();
    expect(await Prediction.findOne({ matchId: id }).lean()).toMatchObject({ status: 'scored', points: 10 });
    await vi.waitFor(() => expect(watcher.seqs().at(-1)).toBe(right.seq));
    const late = await connect(ctx.port, `matchId=${id}&since=0`);
    await vi.waitFor(() => expect(late.seqs()).toEqual([...range(1, 5), right.seq]));
    // Also when the undone ball was the newest one before a restart.
    await undo(right.seq).expect(200);
    const restarted = buildCentre();
    await restarted.matches.sync();
    expect((await restarted.matches.get(id).simulator.bowl({ type: 'run', runs: 1 })).seq).toBe(right.seq + 1);
    await restarted.close();
    await call('patch', `matches/${id}`, { auto: true }).expect(200);
    await undo(right.seq + 1).expect(409);
    await call('post', 'matches/demo/undo', { seq: 1 }).expect(409);
    watcher.ws.close();
    late.ws.close();
    await discard(id);
  });

  it('go on again when the last ball of the match is taken back', async () => {
    const { id } = await liveMatch();
    const ball = async (type, runs) => (await call('post', `matches/${id}/ball`, { type, runs }).expect(201)).body.ball;
    for (let i = 0; i < 6; i += 1) await ball('run', 0);
    const last = await ball('run', 1);
    expect(last.matchComplete).toBe(true);
    await ctx.idle();
    expect((await publicMatch(id)).status).toBe('finished');
    const { match } = (await call('post', `matches/${id}/undo`, { seq: last.seq }).expect(200)).body;
    expect(match).toMatchObject({ status: 'live', auto: false, score: { result: null } });
    for (let i = 0; i < 6; i += 1) await ball('run', 0);
    await ctx.idle();
    expect(await publicMatch(id)).toMatchObject({ status: 'finished', score: { result: 'Match tied' } });
    expect((await ctx.api().get(`/api/matches/${id}/scorecard`)).body.summaries).toHaveLength(2);
    await discard(id);
  });

  it('keep the demo safe', async () => {
    await call('patch', 'matches/demo', { overs: 2 }).expect(409);
    await call('patch', 'matches/demo', { auto: false }).expect(409);
    await call('post', 'matches/demo/end').expect(409);
    await call('delete', 'matches/demo').expect(409);
  });

  it('allow 5 live at once', async () => {
    const live = [];
    for (let i = 0; i < 5; i += 1) live.push((await liveMatch()).id);
    const { id } = await newMatch();
    await call('post', `matches/${id}/start`).expect(409);
    for (const each of [...live, id]) await discard(each);
  });
});

describe('users', () => {
  const change = (id, body) => call('patch', `users/${id}`, body);
  const me = (user) => ctx.api().get('/api/auth/me').set(user.headers);
  const login = (email, password) => ctx.api().post('/api/auth/login').send({ email, password });

  it('are listed and searched, without passwords', async () => {
    const fan = await ctx.fan('Findable (One)');
    const find = async (query) => (await call('get', `users?${query}`).expect(200)).body;
    const byName = await find('search=findable (');
    expect(byName).toMatchObject({ total: 1, more: false, users: [{ id: fan.id, email: fan.email, role: 'fan', suspended: false }] });
    expect(JSON.stringify(byName)).not.toMatch(/hash|\$2/i);
    expect((await find(`search=${fan.email}`)).total).toBe(1);
    expect((await find('show=admin')).users.map((u) => u.id)).toEqual([admin.id]);
    expect((await find('show=suspended')).total).toBe(0);
    await call('get', 'users?before=x').expect(400);
  });

  it('can be renamed, also on their messages', async () => {
    const fan = await ctx.fan();
    await fanPost('demo', 'chat', fan, { text: 'hello' }).expect(201);
    await change(fan.id, { name: 'New Name' }).expect(200);
    expect((await ChatMessage.findOne({ userId: fan.id })).userName).toBe('New Name');
    for (const bad of [{}, { name: ' ' }, { name: 'x'.repeat(41) }, { role: 'boss' }, { suspended: 'yes' }, { password: 'short' }, { password: { $ne: 1 } }]) {
      await change(fan.id, bad).expect(400);
    }
    await change('0'.repeat(24), { name: 'Nobody' }).expect(404);
  });

  it('are signed out and kept out while suspended', async () => {
    const fan = await ctx.fan();
    await change(fan.id, { suspended: true }).expect(200);
    await me(fan).expect(401);
    await fanPost('demo', 'chat', fan, { text: 'hello' }).expect(401);
    expect((await login(fan.email, 'password123').expect(403)).body.error).toMatch(/suspended/);
    await login(fan.email, 'wrong-password').expect(401);
    await change(fan.id, { suspended: false }).expect(200);
    await me(fan).expect(401); // old tokens stay dead
    await login(fan.email, 'password123').expect(200);
  });

  it('get a new password, which ends old sessions', async () => {
    const fan = await ctx.fan();
    await change(fan.id, { password: 'brand-new-1' }).expect(200);
    await me(fan).expect(401);
    await login(fan.email, 'password123').expect(401);
    const { body } = await login(fan.email, 'brand-new-1').expect(200);
    await me({ headers: { Authorization: `Bearer ${body.token}` } }).expect(200);
  });

  it('become admin and fan again', async () => {
    const fan = await ctx.fan();
    await change(fan.id, { role: 'admin' }).expect(200);
    await call('get', 'overview', undefined, fan).expect(200);
    await change(fan.id, { role: 'fan' }).expect(200);
    await call('get', 'overview', undefined, fan).expect(403);
  });

  it('are deleted with everything they made', async () => {
    const fan = await ctx.fan();
    await fanPost('demo', 'chat', fan, { text: 'bye' }).expect(201);
    const { nextOver } = await publicMatch('demo');
    await fanPost('demo', 'predictions', fan, { ...nextOver, bucket: '0-5' }).expect(201);
    await call('delete', `users/${fan.id}`).expect(200);
    await call('delete', `users/${fan.id}`).expect(404);
    await me(fan).expect(401);
    expect(await ChatMessage.countDocuments({ userId: fan.id })).toBe(0);
    expect(await Prediction.countDocuments({ userId: fan.id })).toBe(0);
  });

  it('stop admins from locking themselves out', async () => {
    for (const body of [{ role: 'fan' }, { suspended: true }, { password: 'brand-new-1' }]) await change(admin.id, body).expect(409);
    await call('delete', `users/${admin.id}`).expect(409);
    await change(admin.id, { name: 'Boss' }).expect(200);
  });
});

describe('chat', () => {
  const say = (user, text) => fanPost('demo', 'chat', user, { text });

  it('is searched and deleted, and fans see it go', async () => {
    const fan = await ctx.fan('Chatty');
    const watcher = await connect(ctx.port, 'matchId=demo');
    const { message } = (await say(fan, 'Is this (really) out?').expect(201)).body;
    const find = async (query) => (await call('get', `chat?${query}`).expect(200)).body.messages.map((m) => m.id);
    expect(await find('search=(REALLY)')).toEqual([message.id]);
    expect(await find('search=chatty&matchId=demo')).toEqual([message.id]);
    expect(await find('search=.*')).toEqual([]);
    expect(await find('matchId=other')).toEqual([]);
    await call('delete', `chat/${message.id}`).expect(200);
    await call('delete', `chat/${message.id}`).expect(404);
    await vi.waitFor(() => expect(watcher.messages).toContainEqual({ type: 'chat-deleted', matchId: 'demo', messageId: message.id }));
    watcher.ws.close();
  });

  it('comes in pages, and can be cleared', async () => {
    await ChatMessage.deleteMany({});
    await ChatMessage.insertMany(range(1, 60).map((n) => ({ matchId: 'demo', userId: admin.id, userName: 'A', text: `m${n}` })));
    const first = (await call('get', 'chat?matchId=demo')).body;
    const second = (await call('get', `chat?matchId=demo&before=${first.messages.at(-1).id}`)).body;
    expect([first.messages.length, first.more, second.messages.length, second.more]).toEqual([50, true, 10, false]);
    await call('delete', 'matches/demo/chat').expect(200);
    expect((await ctx.api().get('/api/matches/demo/chat')).body.messages).toEqual([]);
  });

  it('blocks and unblocks a fan', async () => {
    const fan = await ctx.fan('Rude');
    await call('put', `users/${fan.id}/chat-block`).expect(200);
    await say(fan, 'hello').expect(403);
    expect((await call('get', 'blocked')).body.fans).toMatchObject([{ id: fan.id, name: 'Rude' }]);
    await call('delete', `users/${fan.id}/chat-block`).expect(200);
    await say(fan, 'hello').expect(201);
    await call('put', `users/${admin.id}/chat-block`).expect(409);
  });

  it('can be closed for fans', async () => {
    const fan = await ctx.fan();
    await call('patch', 'matches/demo', { chatOpen: false }).expect(200);
    expect((await publicMatch('demo')).chatOpen).toBe(false);
    await say(fan, 'hello').expect(403);
    await say(admin, 'Back soon').expect(201);
    await call('patch', 'matches/demo', { chatOpen: true }).expect(200);
    await say(fan, 'hello').expect(201);
  });
});
