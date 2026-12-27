import { randomUUID } from 'node:crypto';
import mongoose from 'mongoose';

const TTL_MS = 6000;
const RENEW_MS = 2000;

/** Makes sure only one server runs the simulator. If that server dies, another takes over in seconds. */
export class Leader {
  #me = randomUUID();
  #timer = null;
  #stopped = false;
  #leading = false;

  constructor({ name, onStart, onStop }) {
    this.name = name;
    this.onStart = onStart;
    this.onStop = onStop;
  }

  get #leases() {
    return mongoose.connection.collection('leases');
  }

  // Uses the database clock, so servers don't need to agree on the time.
  async #claim() {
    const lease = { owner: this.#me, expiresAt: { $add: ['$$NOW', TTL_MS] } };
    const mineOrExpired = { $or: [{ owner: this.#me }, { $expr: { $lt: ['$expiresAt', '$$NOW'] } }] };
    const { matchedCount } = await this.#leases.updateOne({ _id: this.name, ...mineOrExpired }, [{ $set: lease }]);
    if (matchedCount) return true;
    try {
      await this.#leases.insertOne({ _id: this.name, owner: this.#me, expiresAt: new Date(Date.now() + TTL_MS) });
      return true;
    } catch (err) {
      if (err.code === 11000) return false; // another server holds it
      throw err;
    }
  }

  async start() {
    let leading = false;
    try {
      leading = await this.#claim();
    } catch (err) {
      console.error('Leader check failed:', err.message);
      leading = this.#leading; // keep going; the unique ball index prevents damage
    }
    if (this.#stopped) return;
    if (leading !== this.#leading) {
      this.#leading = leading;
      if (leading) this.onStart();
      else this.onStop();
    }
    this.#timer = setTimeout(() => this.start(), RENEW_MS);
  }

  async stop() {
    this.#stopped = true;
    clearTimeout(this.#timer);
    await this.#leases.deleteOne({ _id: this.name, owner: this.#me });
  }
}
