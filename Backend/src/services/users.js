import { hashPassword } from '../auth.js';
import { HttpError } from '../errors.js';
import { ChatMessage, Prediction, PushSubscription } from '../models/index.js';
import { User } from '../models/User.js';
import { checkName, checkNewPassword } from './accounts.js';

const PAGE = 50;

const forAdmin = (u) => ({
  id: String(u._id), name: u.name, email: u.email, role: u.role, createdAt: u.createdAt,
  suspended: Boolean(u.suspendedAt), chatBlocked: Boolean(u.chatBlockedAt),
});

/** Newest first, one page at a time. `show` is '', 'admin' or 'suspended'. */
export async function searchUsers({ search, show, before }) {
  const contains = { $regex: search.slice(0, 100).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), $options: 'i' };
  const filter = {
    ...(show === 'admin' && { role: 'admin' }),
    ...(show === 'suspended' && { suspendedAt: { $ne: null } }),
    ...(search && { $or: [{ name: contains }, { email: contains }] }),
  };
  const [rows, total] = await Promise.all([
    User.find({ ...filter, ...(before && { _id: { $lt: before } }) }).sort({ _id: -1 }).limit(PAGE + 1).lean(),
    User.countDocuments(filter),
  ]);
  return { users: rows.slice(0, PAGE).map(forAdmin), more: rows.length > PAGE, total };
}

/** Admins can't do these to themselves, so there is always one admin left who can sign in. */
function notYourself(id, admin) {
  if (String(admin._id) === id) throw new HttpError(409, "You can't do this to your own account");
}

/** `body` may have name, role, suspended and password. */
export async function updateUser(id, body, admin) {
  const change = {};
  let signOut = false;
  if (body?.name !== undefined) change.name = checkName(body.name);
  if (body?.role !== undefined) {
    if (!['fan', 'admin'].includes(body.role)) throw new HttpError(400, 'role must be fan or admin');
    notYourself(id, admin);
    change.role = body.role;
    if (body.role === 'admin') change.chatBlockedAt = null;
  }
  if (body?.suspended !== undefined) {
    if (typeof body.suspended !== 'boolean') throw new HttpError(400, 'suspended must be true or false');
    notYourself(id, admin);
    change.suspendedAt = body.suspended ? new Date() : null;
    signOut = body.suspended;
  }
  if (body?.password !== undefined) {
    notYourself(id, admin);
    change.passwordHash = await hashPassword(checkNewPassword(body.password));
    signOut = true;
  }
  if (!Object.keys(change).length) throw new HttpError(400, 'Nothing to change');

  // A new token version signs the person out on every device.
  const user = await User.findByIdAndUpdate(
    id,
    { $set: change, ...(signOut && { $inc: { tokenVersion: 1 } }) },
    { returnDocument: 'after' },
  ).lean();
  if (!user) throw new HttpError(404, 'User not found');
  if (change.name) {
    // Messages and predictions keep a copy of the name.
    await Promise.all([ChatMessage, Prediction].map((model) => model.updateMany({ userId: id }, { userName: change.name })));
  }
  return forAdmin(user);
}

/** Deletes the account and everything it made. Returns the deleted chat messages, so fans' screens can drop them. */
export async function deleteUser(id, admin) {
  notYourself(id, admin);
  const { deletedCount } = await User.deleteOne({ _id: id });
  if (!deletedCount) throw new HttpError(404, 'User not found');
  const messages = await ChatMessage.find({ userId: id }, 'matchId').sort({ _id: -1 }).limit(200).lean();
  await Promise.all([ChatMessage, Prediction, PushSubscription].map((model) => model.deleteMany({ userId: id })));
  return messages.map((m) => ({ matchId: m.matchId, messageId: String(m._id) }));
}
