import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { Ball } from '../src/models/Ball.js';
import { connect, range, setup } from './helpers.js';

let ctx;
beforeAll(async () => {
  ctx = await setup();
});
afterAll(() => ctx?.close());

const bowl = async (count) => {
  for (let i = 0; i < count; i += 1) await ctx.simulator.bowl();
};
const lastSeq = async () => (await ctx.simulator.summary()).lastSeq;

describe('WebSocket', () => {
  it('sends every ball to 50 fans, in order and within a second', async () => {
    const fans = await Promise.all(range(1, 50).map(() => connect(ctx.port, 'matchId=demo&since=0')));
    const delays = [];
    for (const { ws } of fans) {
      ws.on('message', (data) => {
        const message = JSON.parse(data);
        if (message.type === 'ball') delays.push(Date.now() - Date.parse(message.createdAt));
      });
    }
    await bowl(10);
    await vi.waitFor(() => {
      for (const fan of fans) expect(fan.seqs()).toEqual(range(1, 10));
    });
    expect(Math.max(...delays)).toBeLessThan(1000);
    for (const { ws } of fans) ws.close();
  });

  it('replays missed balls before live ones, with no gap or repeat', async () => {
    // Reconnect at many different moments while balls keep coming.
    const start = await lastSeq();
    const bowling = bowl(80);
    const fans = [];
    for (let i = 0; i < 15; i += 1) {
      fans.push(await connect(ctx.port, 'matchId=demo&since=3'));
      await new Promise((resolve) => setTimeout(resolve, 5));
    }
    await bowling;
    await vi.waitFor(() => {
      for (const fan of fans) expect(fan.seqs()).toEqual(range(4, start + 80));
    }, 5000);
    for (const { ws } of fans) ws.close();
  });

  it('sends only live balls when since is missing', async () => {
    const seq = await lastSeq();
    const fan = await connect(ctx.port, 'matchId=demo');
    await bowl(2);
    await vi.waitFor(() => expect(fan.seqs()).toEqual([seq + 1, seq + 2]));
    fan.ws.close();
  });

  it('fills a gap from the database', async () => {
    const seq = await lastSeq();
    const fan = await connect(ctx.port, 'matchId=demo');
    const template = await Ball.findOne({ seq }).lean();
    const [a, b] = [1, 2].map((n) => ({ ...template, _id: undefined, seq: seq + n }));
    await Ball.create([a, b]);
    ctx.hub.send({ type: 'ball', ...b }); // the event for `a` got lost
    await vi.waitFor(() => expect(fan.seqs()).toEqual([seq + 1, seq + 2]));
    await Ball.deleteMany({ seq: { $gt: seq } });
    fan.ws.close();
  });

  it('refuses bad connections', async () => {
    await expect(connect(ctx.port, 'matchId=nope')).rejects.toThrow('404');
    await expect(connect(ctx.port, 'matchId=demo&since=abc')).rejects.toThrow('400');
  });
});
