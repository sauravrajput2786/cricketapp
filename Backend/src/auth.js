import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';
import { HttpError } from './errors.js';
import { User } from './models/User.js';

const BCRYPT_ROUNDS = 10;
// Compared against when the email is unknown, so both cases take the same time.
const DUMMY_HASH = bcrypt.hashSync('not-a-real-password', BCRYPT_ROUNDS);

export const normaliseEmail = (email) => email.trim().toLowerCase();
export const hashPassword = (password) => bcrypt.hash(password, BCRYPT_ROUNDS);

export async function checkPassword(user, password) {
  const matches = await bcrypt.compare(password, user?.passwordHash ?? DUMMY_HASH);
  return Boolean(user) && matches;
}

export function signToken(user, secret) {
  return jwt.sign({ v: user.tokenVersion ?? 0 }, secret, { algorithm: 'HS256', subject: String(user._id), expiresIn: '7d' });
}

/** Returns the user for a token, or null. The role comes from the database, never the token. */
export async function userFromToken(token, secret) {
  let payload;
  try {
    payload = jwt.verify(token, secret, { algorithms: ['HS256'] });
  } catch {
    return null;
  }
  const user = await User.findById(payload.sub).lean();
  if (!user || user.suspendedAt || (payload.v ?? 0) !== (user.tokenVersion ?? 0)) return null;
  return user;
}

/** Sets req.user when there is a valid token, and lets everyone through. */
export function optionalAuth(secret) {
  return async (req, _res, next) => {
    const [scheme, token] = (req.get('authorization') ?? '').split(' ');
    req.user = scheme.toLowerCase() === 'bearer' && token ? await userFromToken(token, secret) : null;
    next();
  };
}

export function requireAuth(secret) {
  const readUser = optionalAuth(secret);
  return (req, res, next) =>
    readUser(req, res, () => {
      if (!req.user) throw new HttpError(401, 'Please sign in');
      next();
    });
}

export function requireAdmin(req, _res, next) {
  if (req.user.role !== 'admin') throw new HttpError(403, 'Admins only');
  next();
}

/** Signup only ever makes fans. The one admin comes from the server settings. */
export async function ensureAdmin({ email, password }) {
  if (!email || !password) return;
  const existing = await User.findOne({ email: normaliseEmail(email) });
  if (existing) {
    if (existing.role !== 'admin') console.warn('ADMIN_EMAIL belongs to a fan account; not promoting it.');
    return;
  }
  await User.create({
    email: normaliseEmail(email),
    name: 'Admin',
    passwordHash: await hashPassword(password),
    role: 'admin',
  });
}
