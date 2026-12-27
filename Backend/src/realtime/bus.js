import { randomUUID } from 'node:crypto';
import { Redis } from 'ioredis';

/**
 * Carries events between servers. Local listeners are always called directly,
 * so if Redis goes down each server still serves its own fans.
 */
export class Bus {
  #id = randomUUID();
  #listeners = new Set();
  #pub = null;
  #sub = null;

  constructor({ redisUrl, channel = 'krikbuzz:events' } = {}) {
    this.channel = channel;
    if (!redisUrl) return;
    this.#pub = new Redis(redisUrl, { enableOfflineQueue: false, maxRetriesPerRequest: 1 });
    this.#sub = new Redis(redisUrl, { maxRetriesPerRequest: null });
    for (const client of [this.#pub, this.#sub]) {
      client.on('error', (err) => console.error('Redis error:', err.message));
    }
    this.#sub.on('message', (_channel, raw) => {
      const { from, event } = JSON.parse(raw);
      if (from !== this.#id) this.#deliver(event, false);
    });
    this.ready = this.#sub.subscribe(channel).catch((err) => console.error('Redis subscribe failed:', err.message));
  }

  /** The shared Redis connection, or null when running as a single server. */
  get redis() {
    return this.#pub;
  }

  /** `listener(event, isLocal)`; isLocal is false when it came from another server. */
  subscribe(listener) {
    this.#listeners.add(listener);
  }

  publish(event) {
    this.#deliver(event, true);
    this.#pub
      ?.publish(this.channel, JSON.stringify({ from: this.#id, event }))
      .catch((err) => console.error('Redis publish failed:', err.message));
  }

  #deliver(event, isLocal) {
    for (const listener of this.#listeners) {
      try {
        listener(event, isLocal);
      } catch (err) {
        console.error('Event listener failed:', err);
      }
    }
  }

  close() {
    this.#pub?.disconnect();
    this.#sub?.disconnect();
  }
}
