import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { Ball } from '../src/models/Ball.js';
import { RateLimiter } from '../src/services/rateLimiter.js';
import { buildCentre, connect, listen, range, setup } from './helpers.js';

const redisUrl = process.env.TEST_REDIS_URL;

let one;
let two;
let twoPort;
beforeAll(async () => {
  const shared = { redisUrl, redisChannel: `test-${randomUUID()}`, intervalMs: 50 };
  one = await setup(shared);
  two = buildCentre(shared);
  twoPort = await listen(two);
  await Promise.all([one.bus.ready, two.bus.ready]);
});
afterAll(async () => {
  await two?.close();
  await one?.close();
});

describe('two servers', () => {
  it.skipIf(!redisUrl)('send the same balls to fans on both, through Redis', async () => {
    await vi.waitFor(() => expect(two.bus.redis.status).toBe('ready'));
    const fans = [await connect(one.port, 'matchId=demo'), await connect(twoPort, 'matchId=demo')];
    for (let i = 0; i < 5; i += 1) {
      await one.simulator.bowl();
      await two.simulator.bowl();
    }
    await vi.waitFor(() => {
      for (const fan of fans) expect(fan.seqs()).toEqual(range(1, 10));
    });
    for (const { ws } of fans) ws.close();
  });

  it.skipIf(!redisUrl)('share one chat limit', async () => {
    const make = ({ bus }) => new RateLimiter({ name: 'test', limit: 5, windowMs: 1000, redis: bus.redis });
    const [a, b] = [make(one), make(two)];
    const key = randomUUID();
    const taken = [];
    for (let i = 0; i < 4; i += 1) taken.push(await a.take(key), await b.take(key));
    expect(taken.filter(Boolean)).toHaveLength(5);
  });

  it('run one simulator, and the other takes over when it stops', async () => {
    await one.leader.start();
    await two.leader.start();
    const running = () => Ball.countDocuments();
    const before = await running();
    await vi.waitFor(async () => expect(await running()).toBeGreaterThan(before + 3));
    await one.leader.stop();
    await one.simulator.stop();
    const stopped = await running();
    await vi.waitFor(async () => expect(await running()).toBeGreaterThan(stopped + 3), { timeout: 8000 });
    const seqs = (await Ball.find().sort({ seq: 1 }).lean()).map((b) => b.seq);
    expect(seqs).toEqual(range(1, seqs.length));
  }, 15_000);
});
