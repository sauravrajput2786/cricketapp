import { HttpError } from '../errors.js';
import { ChatMessage } from '../models/index.js';
import { User } from '../models/User.js';
import { isAllowed } from './moderation.js';

const MAX_LENGTH = 300;
const PAGE = 50;

const publicMessage = (m) => ({
  id: String(m._id), userId: String(m.userId), userName: m.userName, role: m.role, text: m.text, createdAt: m.createdAt,
});

export async function postMessage({ matchId, chatOpen = true, user, text, limiter, llm }) {
  if (user.chatBlockedAt) throw new HttpError(403, 'An admin has blocked you from the chat');
  if (!chatOpen && user.role !== 'admin') throw new HttpError(403, 'The chat is closed right now');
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

/** For the admin: newest first, one page at a time. An empty matchId means every match. */
export async function searchMessages({ matchId, search, before }) {
  const contains = { $regex: search.slice(0, 100).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), $options: 'i' };
  const rows = await ChatMessage.find({
    ...(matchId && { matchId }),
    ...(search && { $or: [{ text: contains }, { userName: contains }] }),
    ...(before && { _id: { $lt: before } }),
  })
    .sort({ _id: -1 })
    .limit(PAGE + 1)
    .lean();
  const page = rows.slice(0, PAGE);
  const users = await User.find({ _id: { $in: page.map((m) => m.userId) }, chatBlockedAt: { $ne: null } }, '_id').lean();
  const blocked = new Set(users.map((u) => String(u._id)));
  return {
    messages: page.map((m) => ({ ...publicMessage(m), matchId: m.matchId, blocked: blocked.has(String(m.userId)) })),
    more: rows.length > PAGE,
  };
}

export async function deleteMessage(id) {
  const message = await ChatMessage.findByIdAndDelete(id).lean();
  if (!message) throw new HttpError(404, 'This message is already deleted');
  return { id: String(message._id), matchId: message.matchId };
}

export async function clearChat(matchId) {
  return (await ChatMessage.deleteMany({ matchId })).deletedCount;
}

export async function blockedFans() {
  const rows = await User.find({ chatBlockedAt: { $ne: null } }).sort({ chatBlockedAt: -1 }).lean();
  return rows.map((u) => ({ id: String(u._id), name: u.name, blockedAt: u.chatBlockedAt }));
}

export async function setBlocked(userId, blocked) {
  const user = await User.findById(userId).lean();
  if (!user) throw new HttpError(404, 'Fan not found');
  if (user.role === 'admin') throw new HttpError(409, "An admin can't be blocked");
  await User.updateOne({ _id: userId }, { chatBlockedAt: blocked ? new Date() : null });
}
