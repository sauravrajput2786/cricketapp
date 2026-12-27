import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { inject } from 'vitest';
import WebSocket from 'ws';
import { connectDb } from '../src/db.js';
import { demoMatch } from '../src/engine/demoMatch.js';
import { createMatchCentre } from '../src/matchCentre.js';

export const jwtSecret = 'test-secret-that-is-at-least-32-characters';

/** A stand-in for the AI. `reply` gets the request and returns text, or throws. */
export function fakeLlm(reply) {
  return {
    available: () => Boolean(reply),
    complete: async (options) => reply(options),
    completeJson: async (options) => JSON.parse(await reply(options)),
  };
}

export function buildCentre({ llm = fakeLlm(null), intervalMs = 20, ...config } = {}) {
  return createMatchCentre({
    config: { jwtSecret, push: {}, ...config },
    match: demoMatch,
    intervalMs,
    llm,
  });
}

export const listen = (centre) =>
  new Promise((resolve) => centre.server.listen(0, () => resolve(centre.server.address().port)));

/** An empty database and a running server for one test file. The simulator starts only when asked to. */
export async function setup(options) {
  const closeDb = await connectDb({ uri: `${inject('mongoUri')}test-${randomUUID()}` });
  const centre = buildCentre(options);
  const port = await listen(centre);
  let fans = 0;
  return {
    ...centre,
    port,
    api: () => request(centre.app),
    async fan(name = `Fan ${(fans += 1)}`) {
      const res = await request(centre.app)
        .post('/api/auth/signup')
        .send({ email: `${randomUUID()}@example.com`, password: 'password123', name })
        .expect(201);
      return { ...res.body.user, headers: { Authorization: `Bearer ${res.body.token}` } };
    },
    async close() {
      await centre.close();
      await closeDb();
    },
  };
}

/** Opens a WebSocket and collects its messages. */
export async function connect(port, query) {
  const ws = new WebSocket(`ws://localhost:${port}/ws?${query}`);
  const messages = [];
  ws.on('message', (data) => messages.push(JSON.parse(data)));
  await new Promise((resolve, reject) => {
    ws.once('open', resolve);
    ws.once('error', reject);
  });
  return { ws, messages, seqs: () => messages.filter((m) => m.type === 'ball').map((m) => m.seq) };
}

export const range = (from, to) => Array.from({ length: to - from + 1 }, (_, i) => from + i);
