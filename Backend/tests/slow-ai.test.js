import { afterAll, beforeAll, expect, it, vi } from 'vitest';
import { connect, fakeLlm, range, setup } from './helpers.js';

let ctx;
let finish;
const waiting = new Promise((resolve) => (finish = resolve));
beforeAll(async () => {
  ctx = await setup({ llm: fakeLlm(() => waiting) });
});
afterAll(() => ctx?.close());

it('keeps balls flowing while the AI hangs', async () => {
  const fan = await connect(ctx.port, 'matchId=demo');
  for (let i = 0; i < 10; i += 1) await ctx.simulator.bowl();
  await vi.waitFor(() => expect(fan.seqs()).toEqual(range(1, 10)));
  finish('Good cricket.');
  await ctx.idle();
  await vi.waitFor(() => expect(fan.messages.filter((m) => m.type === 'commentary')).toHaveLength(10));
  fan.ws.close();
});
