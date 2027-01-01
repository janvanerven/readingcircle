import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import { rateLimit } from 'express-rate-limit';
import path from 'path';
import { TRUST_PROXY, APP_USES_HTTPS } from './config';
import { authRoutes } from './routes/auth';
import { userRoutes } from './routes/users';
import { bookRoutes } from './routes/books';
import { meetRoutes } from './routes/meets';
import { invitationRoutes } from './routes/invitations';
import { exportRoutes } from './routes/export';
import { importJobRoutes } from './routes/importJobs';
import { avatarRoutes } from './routes/avatars';
import { technicalRoutes } from './routes/technical';
import { errorHandler } from './middleware/error';

/** Builds the Express app. Does not touch the database schema or start listening. */
export function createApp() {
  const app = express();

  // Which reverse proxies to trust for the client IP (configurable via TRUST_PROXY)
  app.set('trust proxy', TRUST_PROXY);

  // Security headers (HTTPS-only ones are off when APP_URL is plain http, or browsers could not load the app)
  app.use(helmet({
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'"],
        styleSrc: ["'self'", "'unsafe-inline'"],
        imgSrc: ["'self'", 'https://*.openlibrary.org', 'https://archive.org', 'https://*.archive.org', 'data:'],
        fontSrc: ["'self'"],
        connectSrc: ["'self'"],
        upgradeInsecureRequests: APP_USES_HTTPS ? [] : null,
      },
    },
    strictTransportSecurity: APP_USES_HTTPS,
  }));

  // Global API rate limit (/auth/refresh and /import-jobs have their own, looser limiters; a page can show many /avatars)
  app.use('/api', rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 200,
    skip: (req) => req.path === '/auth/refresh' || req.path.startsWith('/import-jobs') || req.path.startsWith('/avatars/'),
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: 'Too many requests, please try again later' },
  }));

  // Middleware
  app.use(cors({
    origin: process.env.NODE_ENV === 'production' ? false : 'http://localhost:5173',
    credentials: true,
  }));
  // Admin imports can hold up to 500 rows, so they get a larger body limit
  app.use(['/api/books/import', '/api/meets/import', '/api/meets/top5/import', '/api/import-jobs'], express.json({ limit: '2mb' }));
  app.use(express.json({ limit: '100kb' }));
  // Express 5 leaves req.body undefined when nothing was parsed; routes destructure it
  app.use((req, _res, next) => {
    req.body ??= {};
    next();
  });
  app.use(cookieParser());

  // API Routes
  app.use('/api/auth', authRoutes);
  app.use('/api/users', userRoutes);
  app.use('/api/books', bookRoutes);
  app.use('/api/meets', meetRoutes);
  app.use('/api/invitations', invitationRoutes);
  app.use('/api/export', exportRoutes);
  app.use('/api/import-jobs', importJobRoutes);
  app.use('/api/avatars', avatarRoutes);
  app.use('/api/technical', technicalRoutes);

  // API 404 handler — must come before SPA wildcard
  app.all('/api/{*splat}', (_req, res) => {
    res.status(404).json({ error: 'Not found' });
  });

  // Serve static files in production
  if (process.env.NODE_ENV === 'production') {
    const clientPath = path.join(__dirname, '../../client/dist');
    app.use(express.static(clientPath));
    app.get('/{*splat}', (_req, res) => {
      // With a root, dot directories above the app don't make send() answer 404
      res.sendFile('index.html', { root: clientPath });
    });
  }

  // Error handler
  app.use(errorHandler);

  return app;
}
