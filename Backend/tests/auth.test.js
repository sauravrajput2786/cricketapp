import jwt from 'jsonwebtoken';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ensureAdmin } from '../src/auth.js';
import { User } from '../src/models/User.js';
import { jwtSecret, setup } from './helpers.js';

let ctx;
beforeAll(async () => {
  ctx = await setup();
});
afterAll(() => ctx?.close());

const api = () => request(ctx.app);
const signup = (body) => api().post('/api/auth/signup').send(body);
const login = (body) => api().post('/api/auth/login').send(body);
const bearer = (token) => ({ Authorization: `Bearer ${token}` });

describe('auth', () => {
  it('reports health', async () => {
    const res = await api().get('/api/health').expect(200);
    expect(res.body).toEqual({ status: 'ok' });
  });

  it('signs up, logs in and reads the profile', async () => {
    const res = await signup({ email: ' Asha@Example.com ', password: 'password123', name: 'Asha' }).expect(201);
    expect(res.body.user).toEqual({ id: expect.any(String), email: 'asha@example.com', name: 'Asha', role: 'fan' });
    const again = await login({ email: 'asha@example.com', password: 'password123' }).expect(200);
    const me = await api().get('/api/auth/me').set(bearer(again.body.token)).expect(200);
    expect(me.body.user.name).toBe('Asha');
  });

  it('stores a hash, never the password', async () => {
    const user = await User.findOne({ email: 'asha@example.com' }).select('+passwordHash').lean();
    expect(user.passwordHash).toMatch(/^\$2/);
    expect(JSON.stringify(user)).not.toContain('password123');
  });

  it('rejects duplicates, even at the same moment', async () => {
    const body = { email: 'twin@example.com', password: 'password123', name: 'Twin' };
    const results = await Promise.all([signup(body), signup(body)]);
    expect(results.map((r) => r.status).sort()).toEqual([201, 409]);
  });

  it.each([
    [{ email: 'nope', password: 'password123', name: 'A' }],
    [{ email: 'a@example.com', password: 'short', name: 'A' }],
    [{ email: 'a@example.com', password: 'password123' }],
    [{ email: { $gt: '' }, password: 'password123', name: 'A' }],
    [undefined],
  ])('rejects bad signup %#', async (body) => {
    await signup(body).expect(400);
  });

  it('rejects wrong logins and query injection', async () => {
    await login({ email: 'asha@example.com', password: 'wrong-password' }).expect(401);
    await login({ email: 'ghost@example.com', password: 'password123' }).expect(401);
    await login({ email: { $gt: '' }, password: 'password123' }).expect(400);
  });

  it('locks out repeated wrong logins', async () => {
    const bad = { email: 'target@example.com', password: 'wrong-password' };
    for (let i = 0; i < 10; i += 1) await login(bad).expect(401);
    await login(bad).expect(429);
    await login({ email: 'asha@example.com', password: 'password123' }).expect(200);
  });

  it('rejects missing, broken and forged tokens', async () => {
    const forged = jwt.sign({}, 'another-secret', { subject: '000000000000000000000000' });
    await api().get('/api/auth/me').expect(401);
    await api().get('/api/auth/me').set(bearer('rubbish')).expect(401);
    await api().get('/api/auth/me').set(bearer(forged)).expect(401);
  });

  it('lets only admins simulate, and signup cannot make an admin', async () => {
    const url = '/api/matches/demo/simulate';
    await api().post(url).expect(401);

    const sneaky = await signup({ email: 's@example.com', password: 'password123', name: 'S', role: 'admin' });
    expect(sneaky.body.user.role).toBe('fan');
    await api().post(url).set(bearer(sneaky.body.token)).expect(403);
    const claim = jwt.sign({ role: 'admin' }, jwtSecret, { subject: sneaky.body.user.id });
    await api().post(url).set(bearer(claim)).expect(403);

    await ensureAdmin({ email: 'boss@example.com', password: 'password123' });
    const boss = await login({ email: 'boss@example.com', password: 'password123' });
    const res = await api().post(url).set(bearer(boss.body.token)).send({ balls: 3 }).expect(200);
    expect(res.body.balls.map((b) => b.seq)).toEqual([1, 2, 3]);
    await api().post(url).set(bearer(boss.body.token)).send({ balls: 999 }).expect(400);
  });
});
