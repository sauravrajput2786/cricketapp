import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { demoMatch } from '../src/engine/demoMatch.js';
import { Simulator } from '../src/engine/simulator.js';
import { Ball } from '../src/models/Ball.js';
import { setup } from './helpers.js';

let ctx;
beforeAll(async () => {
  ctx = await setup();
});
afterAll(() => ctx?.close());

const api = () => request(ctx.app);

describe('simulator and match API', () => {
  it('shows the match before the first ball', async () => {
    const res = await api().get('/api/matches').expect(200);
    expect(res.body.matches[0]).toMatchObject({ id: 'demo', lastSeq: 0, nextOver: { game: 1, innings: 1, over: 0 }, score: { runs: 0, overs: '0.0' } });
  });

  it('gives clashing bowl() calls their own seq, in order', async () => {
    const balls = await Promise.all(Array.from({ length: 20 }, () => ctx.simulator.bowl()));
    expect(balls.map((b) => b.seq)).toEqual(Array.from({ length: 20 }, (_, i) => i + 1));
  });

  it('returns every ball after since', async () => {
    const res = await api().get('/api/matches/demo/balls?since=15').expect(200);
    expect(res.body.balls.map((b) => b.seq)).toEqual([16, 17, 18, 19, 20]);
    expect(res.body.balls[0]).toMatchObject({ type: 'ball', matchId: 'demo' });
    expect(res.body.balls[0]).not.toHaveProperty('_id');
    await api().get('/api/matches/demo/balls?since=abc').expect(400);
    await api().get('/api/matches/nope/balls').expect(404);
  });

  it('continues the same match after a restart', async () => {
    const before = await ctx.simulator.summary();
    const restarted = new Simulator({ match: demoMatch });
    expect(await restarted.summary()).toEqual(before);
  });

  it('recovers after a failed save without skipping a seq', async () => {
    const { lastSeq } = await ctx.simulator.summary();
    const create = vi.spyOn(Ball, 'create').mockRejectedValueOnce(new Error('db down'));
    await expect(ctx.simulator.bowl()).rejects.toThrow('db down');
    create.mockRestore();
    expect((await ctx.simulator.bowl()).seq).toBe(lastSeq + 1);
  });

  it('runs on its timer and rolls into new games', async () => {
    ctx.simulator.start();
    await vi.waitFor(async () => expect((await ctx.simulator.summary()).game).toBeGreaterThanOrEqual(3), {
      timeout: 20_000,
      interval: 100,
    });
    await ctx.simulator.stop();
    const seqs = (await Ball.find().sort({ seq: 1 }).lean()).map((b) => b.seq);
    expect(seqs).toEqual(seqs.map((_, i) => i + 1));
  }, 25_000);
});
