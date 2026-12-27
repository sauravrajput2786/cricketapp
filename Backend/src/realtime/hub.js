import { WebSocketServer } from 'ws';
import { Ball, publicBall } from '../models/Ball.js';

const HEARTBEAT_MS = 30_000;
const MAX_UNSENT_BYTES = 1024 * 1024;

const ballsAfter = (matchId, since, upTo) =>
  Ball.find({ matchId, seq: { $gt: since, ...(upTo && { $lt: upTo }) } })
    .sort({ seq: 1 })
    .lean();

/** Sends every event of a match to every fan connected to this server. */
export class Hub {
  #wss = new WebSocketServer({ noServer: true, maxPayload: 1024 });
  #rooms = new Map();
  #heartbeat;

  constructor({ matchIds }) {
    for (const id of matchIds) this.#rooms.set(id, { clients: new Set(), lastSeq: null, queue: Promise.resolve() });
    this.#heartbeat = setInterval(() => this.#checkHeartbeats(), HEARTBEAT_MS);
    this.#heartbeat.unref();
  }

  attach(server) {
    server.on('upgrade', (req, socket, head) => {
      socket.on('error', () => {});
      const reject = (status) => socket.end(`HTTP/1.1 ${status}\r\nConnection: close\r\n\r\n`);

      let url;
      try {
        url = new URL(req.url, 'http://localhost');
      } catch {
        return reject('400 Bad Request');
      }
      if (url.pathname !== '/ws') return reject('404 Not Found');
      const matchId = url.searchParams.get('matchId');
      if (!this.#rooms.has(matchId)) return reject('404 Not Found');
      const sinceText = url.searchParams.get('since');
      const since = sinceText ? Number(sinceText) : null;
      if (since !== null && (!Number.isSafeInteger(since) || since < 0)) return reject('400 Bad Request');

      this.#wss.handleUpgrade(req, socket, head, (ws) => this.#join(ws, matchId, since));
    });
  }

  viewers(matchId) {
    return this.#rooms.get(matchId)?.clients.size ?? 0;
  }

  async #join(ws, matchId, since) {
    const room = this.#rooms.get(matchId);
    const client = { ws, alive: true, lastSeq: since ?? 0, held: since === null ? null : [] };
    ws.on('pong', () => (client.alive = true));
    ws.on('close', () => room.clients.delete(client));
    ws.on('error', () => ws.terminate());

    // Join first, so live messages are held while the missed balls load. Nothing can slip between.
    room.clients.add(client);
    if (since === null) return;

    try {
      const cursor = ballsAfter(matchId, since).cursor({ batchSize: 500 });
      for await (const ball of cursor) {
        if (ws.readyState !== ws.OPEN) return;
        this.#sendBall(client, ball.seq, JSON.stringify(publicBall(ball)));
        // Wait for slow connections instead of filling up memory.
        while (ws.bufferedAmount > MAX_UNSENT_BYTES / 2 && ws.readyState === ws.OPEN) {
          await new Promise((resolve) => setTimeout(resolve, 20));
        }
      }
      const { held } = client;
      client.held = null;
      for (const { seq, data } of held) this.#deliver(client, seq, data);
    } catch (err) {
      console.error('Replay failed:', err.message);
      ws.close(1011, 'Replay failed'); // the client reconnects and asks again
    }
  }

  #sendBall(client, seq, data) {
    if (seq <= client.lastSeq) return; // already sent
    client.lastSeq = seq;
    client.ws.send(data);
  }

  #deliver(client, seq, data) {
    if (seq) this.#sendBall(client, seq, data);
    else client.ws.send(data);
  }

  #broadcast(room, message, seq = null) {
    const data = JSON.stringify(message);
    for (const client of room.clients) {
      if (client.ws.readyState !== client.ws.OPEN) continue;
      if (client.held) client.held.push({ seq, data });
      // A fan who can't keep up is dropped, and catches up when they reconnect.
      else if (client.ws.bufferedAmount > MAX_UNSENT_BYTES) client.ws.terminate();
      else this.#deliver(client, seq, data);
    }
  }

  /** Any event with a matchId. Balls go out strictly in order, with gaps filled from the database. */
  send({ matchId, ...message }) {
    const room = this.#rooms.get(matchId);
    if (!room) return;
    if (message.type !== 'ball') {
      this.#broadcast(room, { matchId, ...message });
      return;
    }
    room.queue = room.queue
      .then(async () => {
        const { seq } = message;
        if (room.lastSeq !== null && seq <= room.lastSeq) return;
        if (room.lastSeq !== null && seq > room.lastSeq + 1) {
          for (const ball of await ballsAfter(matchId, room.lastSeq, seq)) {
            this.#broadcast(room, publicBall(ball), ball.seq);
          }
        }
        this.#broadcast(room, { matchId, ...message }, seq);
        room.lastSeq = seq;
      })
      .catch((err) => console.error('Broadcast failed:', err.message));
  }

  #checkHeartbeats() {
    for (const { clients } of this.#rooms.values()) {
      for (const client of clients) {
        if (!client.alive) client.ws.terminate();
        else {
          client.alive = false;
          client.ws.ping();
        }
      }
    }
  }

  close() {
    clearInterval(this.#heartbeat);
    for (const { clients } of this.#rooms.values()) {
      for (const { ws } of clients) ws.close(1001, 'Server restarting');
    }
    this.#wss.close();
  }
}
