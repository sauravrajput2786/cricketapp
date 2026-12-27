import { CommentaryLines } from '../models/index.js';
import { numbersIn } from './grounding.js';

const REFRESH_MS = 2 * 60 * 60 * 1000;
const RETRY_MS = 10 * 60 * 1000;
const KEEP = 60; // lines of each kind
const KEEP_REQUESTS = 25; // left for Ask and chat checks
const ID = 'lines';

// What each kind of ball is, for the AI. The keys are also used to look lines up.
const KINDS = {
  dot: 'no run scored',
  run: 'the batter scored {runs}',
  four: 'the batter hit a FOUR',
  six: 'the batter hit a SIX',
  bowled: 'the batter is out, bowled',
  caught: 'the batter is out, caught by a fielder',
  lbw: 'the batter is out LBW',
  runout: '{out} is run out',
  wide: 'a wide, {runs} to the batting team',
  noball: 'a no-ball, {runs} to the batting team',
  bye: 'byes, {runs} to the batting team',
  legbye: 'leg byes, {runs} to the batting team',
};

const SYSTEM = `You write short, lively cricket commentary lines for a live score app.
For each kind of ball below, write 6 different lines of 5 to 16 words.
Kinds:
${Object.entries(KINDS).map(([key, about]) => `- ${key}: ${about}`).join('\n')}
Rules:
- Give all ${Object.keys(KINDS).length} kinds, with 6 lines each.
- {striker} is the batter, who faces the ball and hits it. {bowler} bowls it. Never mix up the two.
- Use the placeholders {striker}, {bowler}, {team} (the batting team), {runs} (already reads like "1 run" or "3 runs") and {out}.
- Use one or two of {striker}, {bowler}, {team} and {out} in a line, never three. Use {runs} only where the kind above has it, and {out} only for runout.
- You know nothing else. Never mention where the ball went, the kind of delivery or shot, how fast or easy it was,
  fielders, the score, pressure, the match situation, records, earlier balls or any number.
- Do not use he, she, his or her.
- Write like a TV commentator: full, natural sentences in correct cricket English, not lists of short phrases.
Good examples:
dot: "{bowler} wins that little battle, and there is no run for {striker}."
run: "{striker} keeps the scoreboard moving with {runs}."
four: "FOUR! The crowd loves that from {striker}!"
six: "That is huge! {striker} sends {bowler} all the way for SIX!"
bowled: "Bowled him out of nowhere? No, bowled by pure class from {bowler}!" is bad, because it says too much. "Bowled! {bowler} gets through, and {striker} has to go." is good.
runout: "Run out! There is a mix-up, and {out} has to walk back."
bye: "The batters steal byes there, {runs} for {team}."
Reply with one JSON object only, with exactly these keys: ${Object.keys(KINDS).join(', ')}. Each value is an array of 6 strings.`;

// Claims that the ball data can't back up.
const UNKNOWN = /\b(single|couple|easy|easily|quick\w*|sharp\w*|overstep\w*|pressure|trouble|straight|throw|reflex\w*|nudge[sd]?|scoop\w*|tap(?:s|ped)?|in the air|covers?|mid-?wicket|mid-?o(?:n|ff)|square|third man|fine leg|long-?o(?:n|ff)|slips?|gully|edge[ds]?|yorker|bouncer|full toss|googly|spin\w*|swing\w*|seam\w*|pull(?:s|ed)?|drives?|drove|cuts?|sweeps?|hooks?|flick(?:s|ed)?|first|second|third|again|another|last|final|partnership|century|fifty|hat-?trick|maiden|victory|chase|target|he|she|his|her|him)\b/i;
// The batter doing the bowler's job, or the other way round.
const MIXED_UP = /\{striker\} (bowls|delivers|sends down|runs in)|\{bowler\} (hits|bats|faces|smashes|scores|launches|blasts|picks up \{runs\})/i;
const ALLOWED_NUMBER = { four: 4, six: 6 };

/** True when a line is safe for every ball of its kind. */
export function isSafeLine(kind, line) {
  if (typeof line !== 'string' || line.length < 10 || line.length > 160 || line.includes('\n')) return false;
  const slots = line.match(/\{[^}]*\}/g) ?? [];
  if (!slots.some((slot) => slot !== '{runs}')) return false;
  if (slots.some((slot) => !['{striker}', '{bowler}', '{team}', '{runs}', '{out}'].includes(slot))) return false;
  if (MIXED_UP.test(line)) return false;
  if (new Set(slots.filter((slot) => slot !== '{runs}')).size > 2) return false;
  if (/\b(boundary|rope|fence)\b/i.test(line) && kind !== 'four' && kind !== 'six') return false;
  if (slots.includes('{runs}') && !KINDS[kind].includes('{runs}')) return false;
  if (slots.includes('{out}') && kind !== 'runout') return false;
  const rest = line.replace(/\{\w+\}/g, '');
  if (/[{}]/.test(rest) || UNKNOWN.test(rest)) return false;
  return [...numbersIn(rest)].every((n) => n === ALLOWED_NUMBER[kind]);
}

/**
 * Commentary lines written by the AI, with gaps for the names and runs. One request gives lines for hundreds of balls,
 * so every ball can have AI commentary without a request of its own. Saved in the database, shared by every match.
 */
export class PhraseBook {
  #lines = {};
  #updatedAt = 0;
  #loaded = null;
  #triedAt = 0;

  constructor({ llm }) {
    this.llm = llm;
  }

  get size() {
    return Object.values(this.#lines).reduce((total, list) => total + list.length, 0);
  }

  async load() {
    const saved = await CommentaryLines.findById(ID).lean();
    if (!saved) return;
    this.#updatedAt = saved.updatedAt.getTime();
    // Checked again, so lines saved under older rules can't slip through.
    this.#lines = Object.fromEntries(
      Object.keys(KINDS).map((kind) => [kind, (saved.lines[kind] ?? []).filter((line) => isSafeLine(kind, line))]),
    );
  }

  /** Asks for new lines when the saved ones are old. Call it only while someone is watching. */
  async refresh() {
    this.#loaded ??= this.load().catch((err) => {
      this.#loaded = null;
      throw err;
    });
    await this.#loaded;
    const now = Date.now();
    if (now - this.#updatedAt < REFRESH_MS || now - this.#triedAt < RETRY_MS) return;
    // The bigger model: the small one mixes up the players and skips kinds.
    if (!this.llm.available('main', { keep: KEEP_REQUESTS })) return;
    this.#triedAt = now;
    await this.load(); // another server may have done it
    if (now - this.#updatedAt < REFRESH_MS) return;

    const reply = await this.llm.completeJson({
      system: SYSTEM, user: 'Write the lines now.', timeoutMs: 30_000, maxTokens: 5000,
    });
    const lines = {};
    let missing = 0;
    for (const kind of Object.keys(KINDS)) {
      const fresh = (Array.isArray(reply[kind]) ? reply[kind] : []).filter((line) => isSafeLine(kind, line));
      if (!fresh.length) missing += 1;
      lines[kind] = [...new Set([...fresh, ...(this.#lines[kind] ?? [])])].slice(0, KEEP);
    }
    if (missing > 2) throw new Error(`The AI reply had no usable lines for ${missing} kinds of ball`);
    this.#lines = lines;
    this.#updatedAt = now;
    await CommentaryLines.replaceOne({ _id: ID }, { lines, updatedAt: new Date(now) }, { upsert: true });
  }

  /** A line with gaps for this kind of ball, or undefined. */
  pick(kind, seq) {
    const list = this.#lines[kind];
    // Steps through the list in a mixed order, so nearby balls get different lines.
    return list?.length ? list[(seq * 7919) % list.length] : undefined;
  }
}
