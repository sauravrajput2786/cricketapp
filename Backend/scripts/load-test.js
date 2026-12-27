// Checks a running server like the client's test does: 50 fans, every ball within 1 second, then a reconnect.
// Usage: npm run load-test -- https://your-app.onrender.com [fans] [seconds]
import WebSocket from 'ws';

const [base = 'http://localhost:4000', fans = '50', seconds = '30'] = process.argv.slice(2);
const wsUrl = (since) => `${base.replace(/^http/, 'ws')}/ws?matchId=demo&since=${since}`;

const { matches } = await (await fetch(`${base}/api/matches`)).json();
const start = matches.find((m) => m.id === 'demo').lastSeq;

function open(since) {
  const seqs = [];
  const times = new Map();
  const ws = new WebSocket(wsUrl(since));
  ws.on('message', (data) => {
    const message = JSON.parse(data);
    if (message.type !== 'ball') return;
    seqs.push(message.seq);
    times.set(message.seq, { at: Date.now(), sent: Date.parse(message.createdAt) });
  });
  return new Promise((resolve, reject) => {
    ws.once('open', () => resolve({ ws, seqs, times }));
    ws.once('error', reject);
  });
}
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const inOrder = (seqs, first) => seqs.every((seq, i) => seq === first + i);

const clients = await Promise.all(Array.from({ length: Number(fans) }, () => open(start)));
await wait(Number(seconds) * 1000);
for (const { ws } of clients) ws.close();
const last = Math.min(...clients.map((c) => c.seqs.at(-1) ?? 0));

const delays = [];
const spreads = [];
for (let seq = start + 1; seq <= last; seq += 1) {
  const seen = clients.map((c) => c.times.get(seq)).filter(Boolean);
  delays.push(...seen.map((t) => t.at - t.sent));
  spreads.push(Math.max(...seen.map((t) => t.at)) - Math.min(...seen.map((t) => t.at)));
}

const back = await open(start);
await wait(3000);
back.ws.close();

const checks = {
  'every fan got every ball, in order': last > start && clients.every((c) => inOrder(c.seqs, start + 1)),
  'every ball arrived within 1 second': delays.length > 0 && Math.max(...delays) < 1000,
  'reconnect replayed every missed ball': back.seqs.length >= last - start && inOrder(back.seqs, start + 1),
};
console.log(`${fans} fans, ${last - start} balls, slowest ${Math.max(...delays)} ms, first-to-last fan ${Math.max(...spreads)} ms`);
console.log('(On a remote server, "slowest" is only right if both clocks match.)');
for (const [name, ok] of Object.entries(checks)) console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}`);
process.exit(Object.values(checks).every(Boolean) ? 0 : 1);
