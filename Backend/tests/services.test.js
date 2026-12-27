import { describe, expect, it, vi } from 'vitest';
import { demoMatch } from '../src/engine/demoMatch.js';
import { applyBall, createGame } from '../src/engine/scoring.js';
import { findPlayer, topicFromKeywords } from '../src/services/ask.js';
import { Commentator, commentaryIsTrue, templateCommentary } from '../src/services/commentary.js';
import { isGrounded, namesIn } from '../src/services/grounding.js';
import { Llm } from '../src/services/llm.js';
import { hasAbuse, isAllowed } from '../src/services/moderation.js';
import { bucketFor, pointsFor } from '../src/services/predictions.js';
import { RateLimiter } from '../src/services/rateLimiter.js';
import { scorecard } from '../src/services/stats.js';
import { writeSummary } from '../src/services/summary.js';
import { fakeLlm } from './helpers.js';

const names = namesIn(demoMatch);
const outcomes = {
  dot: { type: 'run', runs: 0 }, one: { type: 'run', runs: 1 }, four: { type: 'run', runs: 4 }, six: { type: 'run', runs: 6 },
  wicket: { type: 'wicket' }, wide: { type: 'wide' }, bye: { type: 'bye', runs: 1 }, noball: { type: 'noball' }, legbye: { type: 'legbye', runs: 1 },
};
function play(...keys) {
  let state = createGame({ game: 1, ...demoMatch });
  return keys.map((key, i) => {
    const next = applyBall(state, outcomes[key]);
    state = next.state;
    return { seq: i + 1, ...next.ball };
  });
}

describe('prediction points', () => {
  it('puts runs in the right bucket', () => {
    expect([0, 5, 6, 10, 11, 36].map(bucketFor)).toEqual(['0-5', '0-5', '6-10', '6-10', '11+', '11+']);
  });
  it('gives 10, 3 or 0', () => {
    expect(['0-5', '6-10', '11+'].map((b) => pointsFor(b, 14))).toEqual([0, 3, 10]);
    expect(['0-5', '6-10', '11+'].map((b) => pointsFor(b, 8))).toEqual([3, 10, 3]);
  });
});

describe('scorecard', () => {
  it('adds up batting, bowling and extras', () => {
    const [inn] = scorecard(play('four', 'wide', 'one', 'wicket', 'six', 'bye', 'noball', 'dot'));
    const by = (list, name) => list.find((x) => x.name === name);
    expect(by(inn.batting, 'Aarav Menon')).toMatchObject({ runs: 5, balls: 4, fours: 1, sixes: 0, out: false, strikeRate: 125 });
    expect(by(inn.batting, 'Rohan Kulkarni')).toMatchObject({ runs: 0, balls: 1, out: true });
    expect(inn).toMatchObject({ extras: 3, score: { runs: 14, wickets: 1, overs: '1.0' } });
    // The bye is not charged to the bowler.
    expect(inn.bowling[0]).toMatchObject({ name: 'Pranav Iyer', runs: 13, wickets: 1, overs: '1.0' });
    expect(inn.batting.reduce((sum, b) => sum + b.runs, 0) + inn.extras).toBe(inn.score.runs);
  });
});

describe('AI guardrails', () => {
  it('spots numbers and names that are not in the source', () => {
    const source = 'Aarav Menon with 23 runs off 11 balls';
    expect(isGrounded('Aarav smashed 23 from just 11!', source, names)).toBe(true);
    expect(isGrounded('Aarav smashed 24 from just 11!', source, names)).toBe(false);
    expect(isGrounded('Aarav made a fifty', source, names)).toBe(false);
    expect(isGrounded('Aarav won it with 23 from 11!', source, names)).toBe(false);
    expect(isGrounded('Kabir smashed 23 from just 11!', source, names)).toBe(false);
  });

  it('rejects commentary that is not true to the ball', () => {
    const [dot, four, wicket] = play('dot', 'four', 'wicket');
    expect(commentaryIsTrue('Pranav keeps Aarav quiet.', dot, names)).toBe(true);
    expect(commentaryIsTrue('That is a FOUR!', dot, names)).toBe(false);
    expect(commentaryIsTrue('Aarav hammers it for FOUR!', four, names)).toBe(true);
    expect(commentaryIsTrue('What a six!', four, names)).toBe(false);
    expect(commentaryIsTrue('Aarav is out!', four, names)).toBe(false);
    expect(commentaryIsTrue('Aarav is out!', wicket, names)).toBe(true);
    expect(commentaryIsTrue('Aarav is caught in the deep!', wicket, names)).toBe(false);
  });

  it('has a true ready-made line for every kind of ball', () => {
    for (const key of Object.keys(outcomes)) {
      for (let seq = 1; seq <= 3; seq += 1) {
        const ball = { ...play(key)[0], seq };
        const line = templateCommentary(ball);
        expect(line).not.toMatch(/[{}]|undefined/);
        expect(commentaryIsTrue(line, ball, names)).toBe(true);
      }
    }
  });

  it('falls back when the AI lies, fails or nobody is watching', async () => {
    const [ball] = play('four');
    const line = templateCommentary(ball);
    const match = { ...demoMatch, loops: false };
    const write = (reply, useAi = true, options) => new Commentator({ llm: fakeLlm(reply), match, ...options }).write(ball, { useAi });
    expect(await write(() => 'Aarav nudges it away.')).toBe('Aarav nudges it away.');
    // The endless demo uses ready lines, or it would use up every request.
    expect(await write(() => 'Aarav nudges it away.', true, { match: demoMatch })).toBe(line);
    expect(await write(() => 'Aarav reaches 99!')).toBe(line);
    expect(await write(() => { throw new Error('timeout'); })).toBe(line);
    expect(await write(() => 'Aarav nudges it away.', false)).toBe(line);
  });

  it('checks each summary line against its own facts', async () => {
    const [innings] = scorecard(play('six', 'wicket', 'one'));
    const reply = {
      headline: 'Desert Falcons chased it down!',
      highlights: ['Aarav Menon blasted 99!', 'Pranav Iyer struck: 1 wicket for 7 runs.', 'Over 1 brought 7 runs.'],
    };
    const summary = await writeSummary({ innings, match: demoMatch, llm: fakeLlm(() => JSON.stringify(reply)) });
    expect(summary.headline).toBe('Coastal Chargers finished on 7/1 in 0.3 overs.');
    expect(summary.highlights).toEqual(['Top scorer: Aarav Menon with 6 runs off 2 balls.', ...reply.highlights.slice(1)]);
    expect((await writeSummary({ innings, match: demoMatch, llm: fakeLlm(null) })).highlights).toHaveLength(3);
  });
});

describe('AI request budget', () => {
  it('writes summaries with the commentary model, and only when someone is watching', async () => {
    const [innings] = scorecard(play('six', 'one'));
    const complete = vi.fn(() => '{"highlights":[]}');
    await writeSummary({ innings, match: demoMatch, llm: fakeLlm(complete), useAi: false });
    expect(complete).not.toHaveBeenCalled();
    await writeSummary({ innings, match: demoMatch, llm: fakeLlm(complete) });
    expect(complete.mock.calls.map(([options]) => options.use)).toEqual(['commentary']);
  });
});

describe('question topics without AI', () => {
  it.each([
    ['who is the top scorer?', 'top_scorer'], ['Who has the most wickets?', 'top_bowler'], ['what is the score', 'score'],
    ['How many runs do they need to win?', 'chase'], ['who is batting?', 'at_crease'], ['run rate?', 'run_rate'],
    ['who got out last?', 'last_wicket'], ['how many sixes?', 'boundaries'], ['who won the last match?', 'previous_result'],
    ['who won?', 'result'], ['how many runs has Aarav scored?', 'player'],
    ['Who is the top scorer in IPL history?', 'none'], ['Who will win?', 'none'], ['How many runs has Kohli made?', 'none'],
    ['What is the capital of France?', 'none'], ['How old is Aarav?', 'player'], ['When was Aarav born?', 'none'],
  ])('%s -> %s', (question, topic) => {
    expect(topicFromKeywords(question, demoMatch).topic).toBe(topic);
  });
  it('finds players by part of their name', () => {
    expect(findPlayer('how is menon doing', demoMatch)).toBe('Aarav Menon');
    expect(findPlayer('Virat Kohli', demoMatch)).toBeNull();
  });
});

describe('moderation', () => {
  it.each(['you are a chutiya', 'FUCK this', 'f u c k you', 'fuuuuck', 'sh1t umpire', 'go kill yourself', 'b.i.t.c.h'])('blocks: %s', (t) => {
    expect(hasAbuse(t)).toBe(true);
  });
  it.each(['What a shot!', 'Classic cocktail of pace and spin', 'He needs 4 off 6', 'a b c d', 'kya shot hai bhai!', 'Scunthorpe fan here'])('allows: %s', (t) => {
    expect(hasAbuse(t)).toBe(false);
  });
  it('uses the AI verdict, and the word list if the AI is down', async () => {
    expect(await isAllowed('nasty but clever', fakeLlm(() => 'BLOCK'))).toBe(false);
    expect(await isAllowed('nice shot', fakeLlm(() => 'ALLOW'))).toBe(true);
    const down = fakeLlm(() => { throw new Error('down'); });
    expect(await isAllowed('nice shot', down)).toBe(true);
    expect(await isAllowed('fuck off', down)).toBe(false);
  });
});

describe('AI client', () => {
  const make = (fetch) => new Llm({ apiKey: 'k', baseUrl: 'https://ai.test', models: { main: 'a', commentary: 'b' }, fetch });
  it('pauses only the rate-limited model', async () => {
    const llm = make(vi.fn(async () => new Response('', { status: 429, headers: { 'retry-after': '30' } })));
    await expect(llm.complete({ use: 'commentary', system: 's', user: 'u' })).rejects.toThrow('429');
    expect([llm.available('commentary'), llm.available('main')]).toEqual([false, true]);
  });
  it('reads JSON wrapped in other text', async () => {
    const llm = make(async () => Response.json({ choices: [{ message: { content: '```json\n{"topic":"score"}\n```' } }] }));
    expect(await llm.completeJson({ system: 's', user: 'u' })).toEqual({ topic: 'score' });
  });
});

describe('rate limiter', () => {
  it('allows 5 in the window, then more once it slides', async () => {
    vi.useFakeTimers();
    try {
      const limiter = new RateLimiter({ name: 't', limit: 5, windowMs: 10_000 });
      for (let i = 0; i < 5; i += 1) expect(await limiter.take('a')).toBe(true);
      expect(await limiter.take('a')).toBe(false);
      expect(await limiter.take('b')).toBe(true);
      vi.advanceTimersByTime(10_001);
      expect(await limiter.take('a')).toBe(true);
    } finally {
      vi.useRealTimers();
    }
  });
});
