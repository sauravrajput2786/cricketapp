import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, inject, it, vi } from 'vitest';
import { connectDb } from '../src/db.js';
import { demoMatch } from '../src/engine/demoMatch.js';
import { applyBall, createGame } from '../src/engine/scoring.js';
import { CommentaryLines } from '../src/models/index.js';
import { Commentator } from '../src/services/commentary.js';
import { Llm } from '../src/services/llm.js';
import { PhraseBook, isSafeLine } from '../src/services/phraseBook.js';
import { fakeLlm } from './helpers.js';

let closeDb;
beforeAll(async () => {
  closeDb = await connectDb({ uri: `${inject('mongoUri')}test-${randomUUID()}` });
});
afterAll(() => closeDb?.());

const KINDS = ['dot', 'run', 'four', 'bowled', 'lbw', 'runout', 'wide', 'noball', 'bye', 'legbye'];
const LINES = {
  ...Object.fromEntries(KINDS.map((kind) => [kind, ['A ball from {bowler}.']])),
  six: ['{striker} clears the rope off {bowler} for SIX!', '{striker} brings up 50!'], caught: ['Gone! {striker} is caught off {bowler}.'] };
const ballOf = (outcome) => ({ ...applyBall(createGame({ game: 1, teams: demoMatch.teams, maxOvers: 5 }), outcome).ball, matchId: 'demo', seq: 3 });

describe('AI phrase book', () => {
  it('keeps only lines that are true for every ball of their kind', () => {
    expect(isSafeLine('dot', '{bowler} gives {striker} nothing to hit.')).toBe(true);
    expect(isSafeLine('run', '{striker} picks up {runs} off {bowler}.')).toBe(true);
    for (const [kind, line] of [
      ['dot', 'Nothing doing out there today.'], ['dot', '{striker} drives to cover.'], ['dot', '{striker} scores {runs}.'],
      ['six', '{striker} hits a four!'], ['four', 'FOUR! That is 50 for {striker}.'], ['bowled', '{striker} is bowled by {bowler}, {score}'],
      ['caught', '{out} is caught.'], ['run', 'A quick single for {striker}, {runs}.'], ['caught', '{striker} is caught at the boundary.'],
      ['wide', '{bowler} bowls wide of {striker}, {runs} to {team}.'], ['dot', '{striker} delivers a good one to {bowler}.'], ['dot', 'He beats {striker} again.'], ['dot', 5],
    ]) {
      expect(isSafeLine(kind, line), line).toBe(false);
    }
  });

  it('makes one request, then gives every ball an AI line, also after a restart', async () => {
    const reply = vi.fn(() => JSON.stringify(LINES));
    const phraseBook = new PhraseBook({ llm: fakeLlm(reply) });
    const write = (book, outcome) => new Commentator({ llm: fakeLlm(null), match: demoMatch, phraseBook: book }).write(ballOf(outcome), { useAi: true });
    await phraseBook.refresh();
    await phraseBook.refresh();
    expect(reply).toHaveBeenCalledTimes(1);
    expect(phraseBook.size).toBe(12);
    const six = 'Aarav Menon clears the rope off Pranav Iyer for SIX!';
    expect(await write(phraseBook, { type: 'run', runs: 6 })).toBe(six);
    expect(await write(phraseBook, { type: 'wicket', kind: 'caught' })).toBe('Gone! Aarav Menon is caught off Pranav Iyer.');
    const restarted = new PhraseBook({ llm: fakeLlm(reply) });
    await restarted.refresh();
    expect(reply).toHaveBeenCalledTimes(1);
    expect(await write(restarted, { type: 'run', runs: 6 })).toBe(six);
  });

  it('refuses a reply that skips most kinds, and does not ask again right away', async () => {
    await CommentaryLines.deleteMany({});
    const reply = vi.fn(() => JSON.stringify({ dot: LINES.dot }));
    const phraseBook = new PhraseBook({ llm: fakeLlm(reply) });
    await expect(phraseBook.refresh()).rejects.toThrow('no usable lines');
    await phraseBook.refresh();
    expect(reply).toHaveBeenCalledTimes(1);
    expect(phraseBook.size).toBe(0);
  });

  it('leaves the last requests of the day for important jobs', async () => {
    const answer = { choices: [{ message: { content: 'ok' } }] };
    const fetch = async () => new Response(JSON.stringify(answer), { headers: { 'x-ratelimit-remaining-requests': '10' } });
    const llm = new Llm({ apiKey: 'k', baseUrl: 'http://ai', models: { main: 'a', commentary: 'b' }, fetch });
    expect(llm.available('commentary', { keep: 10 })).toBe(true);
    await llm.complete({ use: 'commentary', system: '', user: '' });
    expect([llm.available('commentary', { keep: 10 }), llm.available('commentary')]).toEqual([false, true]);
  });
});
