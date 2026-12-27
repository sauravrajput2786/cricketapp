import { HttpError } from '../errors.js';
import { ChatMessage } from '../models/index.js';
import { isAllowed } from './moderation.js';

const MAX_LENGTH = 300;

const publicMessage = (m) => ({
  id: String(m._id), userId: String(m.userId), userName: m.userName, role: m.role, text: m.text, createdAt: m.createdAt,
});

export async function postMessage({ matchId, user, text, limiter, llm }) {
  if (typeof text !== 'string' || !text.trim()) throw new HttpError(400, 'text is required');
  const clean = text.trim();
  if (clean.length > MAX_LENGTH) throw new HttpError(400, `Messages can have at most ${MAX_LENGTH} characters`);
  if (!(await limiter.take(`${matchId}:${user._id}`))) {
    throw new HttpError(429, 'Slow down: you can send 5 messages every 10 seconds');
  }
  if (!(await isAllowed(clean, llm))) throw new HttpError(422, 'This message breaks the chat rules, so it was not posted');
  return publicMessage(
    await ChatMessage.create({ matchId, userId: user._id, userName: user.name, role: user.role, text: clean }),
  );
}

export async function recentMessages(matchId) {
  const rows = await ChatMessage.find({ matchId }).sort({ createdAt: -1, _id: -1 }).limit(50).lean();
  return rows.reverse().map(publicMessage);
}
