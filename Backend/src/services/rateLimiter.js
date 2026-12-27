import { randomUUID } from 'node:crypto';

/** Allows `limit` actions per `windowMs` for each key. Shared through Redis when it is available. */
export class RateLimiter {
  #hits = new Map();

  constructor({ name, limit, windowMs, redis = null }) {
    Object.assign(this, { name, limit, windowMs, redis });
  }

  /** Returns true if the action is allowed. */
  async take(key) {
    if (this.redis?.status === 'ready') {
      try {
        return await this.#takeShared(`limit:${this.name}:${key}`);
      } catch (err) {
        console.error('Shared rate limit failed, using the local one:', err.message);
      }
    }
    return this.#takeLocal(key);
  }

  async #takeShared(key) {
    const now = Date.now();
    const id = randomUUID();
    const results = await this.redis
      .multi()
      .zremrangebyscore(key, 0, now - this.windowMs)
      .zadd(key, now, id)
      .zcard(key)
      .pexpire(key, this.windowMs)
      .exec();
    const [error, count] = results[2];
    if (error) throw error;
    if (count <= this.limit) return true;
    await this.redis.zrem(key, id); // a refused action doesn't use up the limit
    return false;
  }

  #takeLocal(key) {
    const oldest = Date.now() - this.windowMs;
    if (this.#hits.size > 10_000) {
      for (const [k, times] of this.#hits) if (times.at(-1) <= oldest) this.#hits.delete(k);
    }
    const recent = (this.#hits.get(key) ?? []).filter((time) => time > oldest);
    const allowed = recent.length < this.limit;
    if (allowed) recent.push(Date.now());
    this.#hits.set(key, recent);
    return allowed;
  }
}
