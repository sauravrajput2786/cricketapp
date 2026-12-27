import { createServer } from 'node:http';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { Ball, publicBall } from '../src/models/Ball.js';
import { Hub } from '../src/realtime/hub.js';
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

/** A second hub that remembers only 5 balls, started like a server that has just restarted. */
async function smallHub() {
  const hub = new Hub({ matchIds: ['demo'], keepRecent: 5 });
  await hub.warmUp();
  const server = createServer();
  hub.attach(server);
  await new Promise((resolve) => server.listen(0, resolve));
  hub.port = server.address().port;
  return {
    hub,
    async bowlMore(count) {
      for (let i = 0; i < count; i += 1) hub.send(publicBall(await ctx.simulator.bowl()));
    },
    async close() {
      hub.close();
      await new Promise((resolve) => server.close(resolve));
    },
  };
}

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

  it('replays from the database when the missed balls are no longer in memory', async () => {
    const { hub, close, bowlMore } = await smallHub();
    const seq = await lastSeq();
    const bowling = bowlMore(20);
    const fan = await connect(hub.port, 'matchId=demo&since=3');
    await bowling;
    await vi.waitFor(() => expect(fan.seqs()).toEqual(range(4, seq + 20)));
    fan.ws.close();
    await close();
  });

  it('replays recent balls from memory, with their commentary, even right after a restart', async () => {
    const { hub, close } = await smallHub();
    const seq = await lastSeq();
    hub.send({ type: 'commentary', matchId: 'demo', ballSeq: seq, text: 'Lovely shot.' });
    const find = vi.spyOn(Ball, 'find');
    const fan = await connect(hub.port, `matchId=demo&since=${seq - 5}`);
    await vi.waitFor(() => expect(fan.seqs()).toEqual(range(seq - 4, seq)));
    expect(find).not.toHaveBeenCalled();
    expect(fan.messages.at(-1).commentary).toBe('Lovely shot.');
    find.mockRestore();
    fan.ws.close();
    await close();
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
