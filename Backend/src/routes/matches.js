import { Router } from 'express';
import { ipKeyGenerator } from 'express-rate-limit';
import { optionalAuth, requireAdmin, requireAuth } from '../auth.js';
import { HttpError } from '../errors.js';
import { Ball, publicBall } from '../models/Ball.js';
import { InningsSummary } from '../models/index.js';
import { askTheMatch } from '../services/ask.js';
import { postMessage, recentMessages } from '../services/chat.js';
import { leaderboard, myPredictions, predict } from '../services/predictions.js';
import { RateLimiter } from '../services/rateLimiter.js';
import { scorecard } from '../services/stats.js';

const MAX_SIMULATE = 36;

export function matchRoutes({ jwtSecret, matches, bus, llm, push }) {
  const router = Router();
  const auth = requireAuth(jwtSecret);
  const { redis } = bus;
  const chatLimit = new RateLimiter({ name: 'chat', limit: 5, windowMs: 10_000, redis });
  const askLimit = new RateLimiter({ name: 'ask', limit: 15, windowMs: 60_000, redis });

  router.param('id', (req, _res, next, id) => {
    req.entry = matches.get(id);
    req.simulator = req.entry?.simulator;
    next(req.entry ? undefined : new HttpError(404, 'Match not found'));
  });

  router.get('/', async (_req, res) => {
    res.json({ matches: await matches.list() });
  });

  router.get('/:id/balls', async (req, res) => {
    const since = Number(req.query.since ?? 0);
    if (!Number.isSafeInteger(since) || since < 0) {
      throw new HttpError(400, 'since must be a whole number, 0 or more');
    }
    const balls = await Ball.find({ matchId: req.params.id, seq: { $gt: since } }).sort({ seq: 1 }).lean();
    res.json({ balls: balls.map(publicBall) });
  });

  router.get('/:id/scorecard', async (req, res) => {
    const { game } = await req.simulator.summary();
    const [balls, summaries] = await Promise.all([
      Ball.find({ matchId: req.params.id, game }).sort({ seq: 1 }).lean(),
      InningsSummary.find({ matchId: req.params.id }).sort({ game: -1, innings: -1 }).limit(2).lean(),
    ]);
    res.json({ game, innings: scorecard(balls), summaries: summaries.map(({ _id, ...summary }) => summary) });
  });

  router.post('/:id/predictions', auth, async (req, res) => {
    if (req.entry.status === 'finished') throw new HttpError(409, 'This match is over');
    const prediction = await predict({ match: req.simulator.match, user: req.user, body: req.body });
    res.status(201).json({ prediction });
  });

  router.get('/:id/predictions/me', auth, async (req, res) => {
    res.json({ predictions: await myPredictions(req.params.id, req.user._id) });
  });

  router.get('/:id/leaderboard', async (req, res) => {
    res.json({ leaderboard: await leaderboard(req.params.id) });
  });

  router.get('/:id/chat', async (req, res) => {
    res.json({ messages: await recentMessages(req.params.id) });
  });

  router.post('/:id/chat', auth, async (req, res) => {
    const matchId = req.params.id;
    const { chatOpen } = req.entry;
    const message = await postMessage({ matchId, chatOpen, user: req.user, text: req.body?.text, limiter: chatLimit, llm });
    bus.publish({ type: 'chat', matchId, message });
    res.status(201).json({ message });
  });

  router.post('/:id/ask', optionalAuth(jwtSecret), async (req, res) => {
    const question = req.body?.question;
    if (typeof question !== 'string' || !question.trim()) throw new HttpError(400, 'question is required');
    if (question.length > 300) throw new HttpError(400, 'Questions can have at most 300 characters');
    if (!(await askLimit.take(req.user ? String(req.user._id) : ipKeyGenerator(req.ip)))) {
      throw new HttpError(429, 'Too many questions. Please wait a minute.');
    }
    res.json({ answer: await askTheMatch(question.trim(), { llm, match: req.simulator.match }) });
  });

  router.post('/:id/push', auth, async (req, res) => {
    await push.subscribe({ matchId: req.params.id, userId: req.user._id, subscription: req.body?.subscription });
    res.status(201).json({ subscribed: true });
  });

  router.delete('/:id/push', auth, async (req, res) => {
    await push.unsubscribe({ userId: req.user._id, endpoint: req.body?.endpoint });
    res.json({ subscribed: false });
  });

  // Bowls extra balls right away. Body: { "balls": 1-36 }, default 1.
  router.post('/:id/simulate', auth, requireAdmin, async (req, res) => {
    const count = req.body?.balls ?? 1;
    if (!Number.isInteger(count) || count < 1 || count > MAX_SIMULATE) {
      throw new HttpError(400, `balls must be a whole number from 1 to ${MAX_SIMULATE}`);
    }
    const balls = [];
    for (let i = 0; i < count; i += 1) {
      const ball = await req.simulator.bowl();
      balls.push(publicBall(ball));
      if (ball.matchComplete && !req.entry.match.loops) break;
    }
    res.json({ balls });
  });

  return router;
}
