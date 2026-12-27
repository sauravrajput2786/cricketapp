import { WebSocketServer } from 'ws';
import { Ball, publicBall } from '../models/Ball.js';

const HEARTBEAT_MS = 30_000;
const QUIET_MS = 5000;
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
  #quietCheck;

  constructor({ matchIds = [], keepRecent = 500 } = {}) {
    this.keepRecent = keepRecent;
    for (const id of matchIds) this.addRoom(id);
    this.#quietCheck = setInterval(() => this.#fillSilence(), QUIET_MS);
    this.#quietCheck.unref();
    this.#heartbeat = setInterval(() => this.#checkHeartbeats(), HEARTBEAT_MS);
    this.#heartbeat.unref();
  }

  /** Drops balls the admin took back, so they are not replayed. */
  forget(id, seqs) {
    const room = this.#rooms.get(id);
    if (room) room.recent = room.recent.filter(({ ball }) => !seqs.includes(ball.seq));
  }

  addRoom(id) {
    if (this.#rooms.has(id)) return;
    this.#rooms.set(id, { clients: new Set(), lastSeq: null, recent: [], queue: Promise.resolve(), sentAt: 0 });
  }

  removeRoom(id) {
    for (const { ws } of this.#rooms.get(id)?.clients ?? []) ws.close(1000, 'Match removed');
    this.#rooms.delete(id);
  }

  roomIds() {
    return [...this.#rooms.keys()];
  }

  /** Loads the latest balls into memory. Call before taking connections: after a restart every fan returns at once. */
  async warmUp() {
    for (const [matchId, room] of this.#rooms) {
      const balls = await Ball.find({ matchId }).sort({ seq: -1 }).limit(this.keepRecent).lean();
      for (const ball of balls.reverse()) this.#remember(room, publicBall(ball));
    }
  }

  /** Keeps the latest balls, in order and without gaps, so most replays don't need the database. */
  #remember(room, ball) {
    room.lastSeq = ball.seq;
    room.recent.push({ ball, data: JSON.stringify(ball) });
    if (room.recent.length > this.keepRecent) room.recent.shift();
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

  /** Fans on one match, or on all of them. */
  viewers(matchId) {
    if (matchId) return this.#rooms.get(matchId)?.clients.size ?? 0;
    return [...this.#rooms.values()].reduce((total, room) => total + room.clients.size, 0);
  }

  async #join(ws, matchId, since) {
    const room = this.#rooms.get(matchId);
    const client = { ws, alive: true, lastSeq: since ?? 0, held: null };
    ws.on('pong', () => (client.alive = true));
    ws.on('close', () => room.clients.delete(client));
    ws.on('error', () => ws.terminate());

    if (since === null) {
      room.clients.add(client);
      return;
    }
    if (room.recent.length && since >= room.recent[0].ball.seq - 1) {
      // Everything missed is in memory. This runs in one go, so no live ball can slip between.
      for (const { ball, data } of room.recent) this.#sendBall(client, ball.seq, data);
      room.clients.add(client);
      return;
    }

    // Older balls come from the database. Join first, so live messages are held while they load.
    client.held = [];
    room.clients.add(client);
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
    room.sentAt = Date.now();
    const data = JSON.stringify(message);
    for (const client of room.clients) {
      if (client.ws.readyState !== client.ws.OPEN) continue;
      if (client.held) client.held.push({ seq, data });
      // A fan who can't keep up is dropped, and catches up when they reconnect.
      else if (client.ws.bufferedAmount > MAX_UNSENT_BYTES) client.ws.terminate();
      else this.#deliver(client, seq, data);
    }
  }

  /** One message to every fan of every match. */
  sendAll(message) {
    for (const [matchId, room] of this.#rooms) this.#broadcast(room, { matchId, ...message });
  }

  /** A match waiting for its next ball still sends something, so the app knows it is connected. */
  #fillSilence() {
    for (const [matchId, room] of this.#rooms) {
      if (Date.now() - room.sentAt >= QUIET_MS) this.#broadcast(room, { matchId, type: 'heartbeat' });
    }
  }

  /** Any event with a matchId. Balls go out strictly in order, with gaps filled from the database. */
  send({ matchId, ...message }) {
    const room = this.#rooms.get(matchId);
    if (!room) return;
    if (message.type !== 'ball') {
      if (message.type === 'commentary') this.#addCommentary(room, message);
      this.#broadcast(room, { matchId, ...message });
      return;
    }
    room.queue = room.queue
      .then(async () => {
        const { seq } = message;
        if (room.lastSeq !== null && seq <= room.lastSeq) return;
        if (room.lastSeq !== null && seq > room.lastSeq + 1) {
          for (const ball of await ballsAfter(matchId, room.lastSeq, seq)) {
            this.#sendLive(room, publicBall(ball));
          }
        }
        this.#sendLive(room, { matchId, ...message });
      })
      .catch((err) => console.error('Broadcast failed:', err.message));
  }

  #sendLive(room, ball) {
    this.#remember(room, ball);
    this.#broadcast(room, ball, ball.seq);
  }

  #addCommentary(room, { ballSeq, text }) {
    const entry = room.recent.findLast(({ ball }) => ball.seq === ballSeq);
    if (!entry) return;
    entry.ball = { ...entry.ball, commentary: text };
    entry.data = JSON.stringify(entry.ball);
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
    clearInterval(this.#quietCheck);
    for (const { clients } of this.#rooms.values()) {
      for (const { ws } of clients) ws.close(1001, 'Server restarting');
    }
    this.#wss.close();
  }
}
