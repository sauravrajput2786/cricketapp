import { Router } from 'express';
import { ipKeyGenerator, rateLimit } from 'express-rate-limit';
import { checkPassword, hashPassword, normaliseEmail, requireAuth, signToken } from '../auth.js';
import { HttpError } from '../errors.js';
import { User, publicUser } from '../models/User.js';

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MINUTES = 60 * 1000;

function text(value, field) {
  if (typeof value !== 'string' || !value.trim()) throw new HttpError(400, `${field} is required`);
  return value;
}

export function authRoutes({ jwtSecret }) {
  const router = Router();
  const tooMany = { error: 'Too many attempts. Please try again later.' };

  const signupLimit = rateLimit({ windowMs: 15 * MINUTES, limit: 300, message: tooMany });
  // Counts failed logins only, per email and IP address.
  const loginLimit = rateLimit({
    windowMs: 15 * MINUTES,
    limit: 10,
    skipSuccessfulRequests: true,
    keyGenerator: (req) => `${ipKeyGenerator(req.ip)}|${String(req.body?.email ?? '').trim().toLowerCase()}`,
    message: tooMany,
  });

  router.post('/signup', signupLimit, async (req, res) => {
    const body = req.body ?? {};
    const email = normaliseEmail(text(body.email, 'Email'));
    const password = text(body.password, 'Password');
    const name = text(body.name, 'Name').trim();

    if (email.length > 254 || !EMAIL.test(email)) throw new HttpError(400, 'Enter a valid email');
    if (password.length < 8) throw new HttpError(400, 'Password must be at least 8 characters');
    // bcrypt ignores everything after 72 bytes.
    if (Buffer.byteLength(password) > 72) throw new HttpError(400, 'Password is too long');
    if (name.length > 40) throw new HttpError(400, 'Name must be 40 characters or less');

    let user;
    try {
      // The role is never read from the request.
      user = await User.create({ email, name, passwordHash: await hashPassword(password) });
    } catch (err) {
      if (err.code === 11000) throw new HttpError(409, 'This email is already registered');
      throw err;
    }
    res.status(201).json({ token: signToken(user, jwtSecret), user: publicUser(user) });
  });

  router.post('/login', loginLimit, async (req, res) => {
    const body = req.body ?? {};
    const email = normaliseEmail(text(body.email, 'Email'));
    const password = text(body.password, 'Password');

    const user = await User.findOne({ email }).select('+passwordHash').lean();
    if (!(await checkPassword(user, password))) throw new HttpError(401, 'Wrong email or password');
    res.json({ token: signToken(user, jwtSecret), user: publicUser(user) });
  });

  router.get('/me', requireAuth(jwtSecret), (req, res) => {
    res.json({ user: publicUser(req.user) });
  });

  return router;
}
