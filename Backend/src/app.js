import { existsSync } from 'node:fs';
import path from 'node:path';
import express from 'express';
import helmet from 'helmet';
import { HttpError, errorHandler } from './errors.js';
import { adminRoutes } from './routes/admin.js';
import { authRoutes } from './routes/auth.js';
import { matchRoutes } from './routes/matches.js';

const FRONTEND = path.resolve(import.meta.dirname, '../../frontend/dist');

export function createApp({ config, matches, hub, bus, llm, phraseBook, push }) {
  const { jwtSecret } = config;
  const app = express();
  // Render sits in front of the app, so the real client IP is one hop away.
  if (config.production) app.set('trust proxy', 1);
  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          connectSrc: ["'self'", 'ws:', 'wss:'],
          upgradeInsecureRequests: null, // would break testing on a phone over http
        },
      },
    }),
  );
  app.use(express.json({ limit: '20kb' }));

  app.get('/api/health', (_req, res) => res.json({ status: 'ok' }));
  app.get('/api/push/key', (_req, res) => res.json({ publicKey: push.publicKey }));
  app.use('/api/auth', authRoutes({ jwtSecret }));
  app.use('/api/matches', matchRoutes({ jwtSecret, matches, bus, llm, push }));
  app.use('/api/admin', adminRoutes({ jwtSecret, matches, hub, bus, llm, phraseBook }));
  app.use('/api', () => {
    throw new HttpError(404, 'Not found');
  });

  // In production one service serves the API and the built frontend.
  if (existsSync(FRONTEND)) {
    // Files in /assets have a hash in their name, so they never change.
    app.use('/assets', express.static(path.join(FRONTEND, 'assets'), { immutable: true, maxAge: '1y', fallthrough: false }));
    app.use(express.static(FRONTEND));
    app.get('/{*path}', (_req, res) => res.sendFile(path.join(FRONTEND, 'index.html')));
  }

  app.use(errorHandler);
  return app;
}
