import { sendNotification } from 'web-push';
import { HttpError } from '../errors.js';
import { PushSubscription } from '../models/index.js';

// Only real browser push services, so nobody can make our server call other addresses.
const PUSH_HOSTS = [/^fcm\.googleapis\.com$/, /\.push\.services\.mozilla\.com$/, /\.push\.apple\.com$/, /\.notify\.windows\.com$/];

export class Push {
  constructor({ publicKey, privateKey, subject }) {
    this.publicKey = publicKey && privateKey ? publicKey : null;
    this.vapidDetails = { subject, publicKey, privateKey };
  }

  async subscribe({ matchId, userId, subscription }) {
    if (!this.publicKey) throw new HttpError(503, 'Notifications are not set up on this server');
    const { endpoint, keys } = subscription ?? {};
    let url;
    try {
      url = new URL(endpoint);
    } catch {
      throw new HttpError(400, 'Invalid subscription');
    }
    const validKeys = typeof keys?.p256dh === 'string' && typeof keys?.auth === 'string';
    if (url.protocol !== 'https:' || !PUSH_HOSTS.some((host) => host.test(url.hostname)) || !validKeys) {
      throw new HttpError(400, 'Invalid subscription');
    }
    await PushSubscription.findOneAndUpdate(
      { endpoint: url.href },
      { $set: { keys: { p256dh: keys.p256dh, auth: keys.auth }, matchId, userId } },
      { upsert: true },
    );
  }

  async unsubscribe({ userId, endpoint }) {
    if (typeof endpoint !== 'string') throw new HttpError(400, 'endpoint is required');
    await PushSubscription.deleteOne({ endpoint, userId });
  }

  async wicket(ball) {
    if (!this.publicKey) return;
    const payload = JSON.stringify({
      title: `Wicket! ${ball.battingTeam} ${ball.score.runs}/${ball.score.wickets}`,
      body: `${ball.playerOut ?? ball.striker} is ${ball.wicketKind === 'runout' ? 'run out' : `out to ${ball.bowler}`} (${ball.score.overs} ov)`,
    });
    const subscriptions = await PushSubscription.find({ matchId: ball.matchId }).lean();
    for (let i = 0; i < subscriptions.length; i += 50) {
      await Promise.all(subscriptions.slice(i, i + 50).map((sub) => this.#send(sub, payload)));
    }
  }

  async #send(sub, payload) {
    try {
      await sendNotification(sub, payload, { TTL: 60, timeout: 10_000, vapidDetails: this.vapidDetails });
    } catch (err) {
      if (err.statusCode === 404 || err.statusCode === 410) await PushSubscription.deleteOne({ _id: sub._id });
      else console.warn('Push failed:', err.message);
    }
  }
}
