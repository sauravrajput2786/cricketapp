import { Router } from 'express';
import mongoose from 'mongoose';
import { requireAdmin, requireAuth } from '../auth.js';
import { HttpError } from '../errors.js';
import { publicBall } from '../models/Ball.js';
import { ChatMessage, Prediction } from '../models/index.js';
import { User } from '../models/User.js';
import { blockedFans, clearChat, deleteMessage, searchMessages, setBlocked } from '../services/chat.js';
import { createTeam, deleteTeam, listTeams, updateTeam } from '../services/teams.js';
import { deleteUser, searchUsers, updateUser } from '../services/users.js';

const text = (value) => (typeof value === 'string' ? value : '');

/** Everything the admin panel uses. Every route here is for admins only. */
export function adminRoutes({ jwtSecret, matches, hub, bus, llm, phraseBook }) {
  const router = Router();
  router.use(requireAuth(jwtSecret), requireAdmin);

  const checkId = (_req, _res, next, id) => next(mongoose.isValidObjectId(id) ? undefined : new HttpError(404, 'Not found'));
  for (const name of ['teamId', 'messageId', 'userId']) router.param(name, checkId);
  const knownMatch = (id) => matches.get(id) ?? (() => { throw new HttpError(404, 'Match not found'); })();

  router.get('/overview', async (_req, res) => {
    const [fans, messages, predictions, blocked] = await Promise.all([
      User.countDocuments({ role: 'fan' }), ChatMessage.estimatedDocumentCount(),
      Prediction.estimatedDocumentCount(), User.countDocuments({ chatBlockedAt: { $ne: null } }),
    ]);
    res.json({ fans, messages, predictions, blocked, watching: hub.viewers(), ai: llm.available(), aiLines: phraseBook.size });
  });

  // Matches
  router.get('/matches', async (_req, res) => {
    const list = await matches.list();
    res.json({
      matches: list.map((m) => ({
        ...m,
        watching: hub.viewers(m.id),
        players: Object.fromEntries(matches.get(m.id)?.match.teams.map((t) => [t.name, t.players]) ?? []),
        teamIds: matches.get(m.id)?.match.teams.map((t) => t.teamId ?? null),
      })),
    });
  });
  router.post('/matches', async (req, res) => res.status(201).json({ match: await matches.create(req.body) }));
  router.patch('/matches/:id', async (req, res) => res.json({ match: await matches.update(req.params.id, req.body) }));
  router.post('/matches/:id/start', async (req, res) => res.json({ match: await matches.start(req.params.id, req.body) }));
  router.post('/matches/:id/end', async (req, res) => res.json({ match: await matches.end(req.params.id) }));
  router.delete('/matches/:id', async (req, res) => {
    await matches.remove(req.params.id);
    res.json({ deleted: true });
  });
  // Adds one ball with the result the admin picked. Body: { type, runs }, and for a wicket { kind, out }.
  // `bowler`, `striker` and `nonStriker` are optional player names.
  router.post('/matches/:id/ball', async (req, res) => {
    const { type, runs = 0, kind, out, bowler, striker, nonStriker } = req.body ?? {};
    if ([bowler, striker, nonStriker].some((name) => name !== undefined && typeof name !== 'string')) {
      throw new HttpError(400, 'bowler, striker and nonStriker must be player names');
    }
    res.status(201).json({ ball: publicBall(await knownMatch(req.params.id).simulator.bowl({ type, runs, kind, out }, { bowler, striker, nonStriker })) });
  });
  router.post('/matches/:id/undo', async (req, res) => res.json({ match: await matches.undo(req.params.id, req.body?.seq) }));

  // Teams
  router.get('/teams', async (_req, res) => res.json({ teams: await listTeams() }));
  router.post('/teams', async (req, res) => res.status(201).json({ team: await createTeam(req.body) }));
  router.put('/teams/:teamId', async (req, res) => res.json({ team: await updateTeam(req.params.teamId, req.body) }));
  router.delete('/teams/:teamId', async (req, res) => {
    await deleteTeam(req.params.teamId);
    res.json({ deleted: true });
  });

  // Users
  router.get('/users', async (req, res) => {
    const before = text(req.query.before);
    if (before && !mongoose.isValidObjectId(before)) throw new HttpError(400, 'before must be a user id');
    res.json(await searchUsers({ search: text(req.query.search).trim(), show: text(req.query.show), before }));
  });
  router.patch('/users/:userId', async (req, res) => {
    res.json({ user: await updateUser(req.params.userId, req.body, req.user) });
  });
  router.delete('/users/:userId', async (req, res) => {
    const messages = await deleteUser(req.params.userId, req.user);
    for (const message of messages) bus.publish({ type: 'chat-deleted', ...message });
    res.json({ deleted: true });
  });

  // Chat
  router.get('/chat', async (req, res) => {
    const before = text(req.query.before);
    if (before && !mongoose.isValidObjectId(before)) throw new HttpError(400, 'before must be a message id');
    res.json(await searchMessages({ matchId: text(req.query.matchId), search: text(req.query.search).trim(), before }));
  });
  router.delete('/chat/:messageId', async (req, res) => {
    const { matchId, id } = await deleteMessage(req.params.messageId);
    bus.publish({ type: 'chat-deleted', matchId, messageId: id });
    res.json({ deleted: true });
  });
  router.delete('/matches/:id/chat', async (req, res) => {
    knownMatch(req.params.id);
    const deleted = await clearChat(req.params.id);
    bus.publish({ type: 'chat-cleared', matchId: req.params.id });
    res.json({ deleted });
  });
  router.get('/blocked', async (_req, res) => res.json({ fans: await blockedFans() }));
  router.put('/users/:userId/chat-block', async (req, res) => {
    await setBlocked(req.params.userId, true);
    res.json({ blocked: true });
  });
  router.delete('/users/:userId/chat-block', async (req, res) => {
    await setBlocked(req.params.userId, false);
    res.json({ blocked: false });
  });

  return router;
}
