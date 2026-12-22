import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import { rateLimit } from 'express-rate-limit';
import path from 'path';
import { TRUST_PROXY, APP_URL, APP_USES_HTTPS } from './config';
import { seedAdmin, initDummyHash } from './services/auth';
import { pruneExpiredSessions } from './services/sessions';
import { authRoutes } from './routes/auth';
import { userRoutes } from './routes/users';
import { bookRoutes } from './routes/books';
import { meetRoutes } from './routes/meets';
import { invitationRoutes } from './routes/invitations';
import { exportRoutes } from './routes/export';
import { importJobRoutes } from './routes/importJobs';
import { resumeImportJobs } from './services/importJobs';
import { seedBooks } from './services/seedBooks';
import { errorHandler } from './middleware/error';
import { initializeDatabase } from './db/init';
import { sqlite } from './db';

const app = express();
const PORT = parseInt(process.env.PORT || '3000', 10);

// Which reverse proxies to trust for the client IP (configurable via TRUST_PROXY)
app.set('trust proxy', TRUST_PROXY);

// Security headers (HTTPS-only ones are off when APP_URL is plain http, or browsers could not load the app)
app.use(helmet({
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      scriptSrc: ["'self'"],
      styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
      imgSrc: ["'self'", 'https://*.openlibrary.org', 'https://archive.org', 'https://*.archive.org', 'data:'],
      fontSrc: ["'self'", 'https://fonts.gstatic.com'],
      connectSrc: ["'self'", 'https://fonts.googleapis.com', 'https://fonts.gstatic.com'],
      upgradeInsecureRequests: APP_USES_HTTPS ? [] : null,
    },
  },
  strictTransportSecurity: APP_USES_HTTPS,
}));

// Global API rate limit (/auth/refresh and /import-jobs have their own, looser limiters)
app.use('/api', rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 200,
  skip: (req) => req.path === '/auth/refresh' || req.path.startsWith('/import-jobs'),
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
app.use(['/api/books/import', '/api/meets/import', '/api/import-jobs'], express.json({ limit: '2mb' }));
app.use(express.json({ limit: '100kb' }));
app.use(cookieParser());

// API Routes
app.use('/api/auth', authRoutes);
app.use('/api/users', userRoutes);
app.use('/api/books', bookRoutes);
app.use('/api/meets', meetRoutes);
app.use('/api/invitations', invitationRoutes);
app.use('/api/export', exportRoutes);
app.use('/api/import-jobs', importJobRoutes);

// API 404 handler — must come before SPA wildcard
app.all('/api/*', (_req, res) => {
  res.status(404).json({ error: 'Not found' });
});

// Serve static files in production
if (process.env.NODE_ENV === 'production') {
  const clientPath = path.join(__dirname, '../../client/dist');
  app.use(express.static(clientPath));
  app.get('*', (_req, res) => {
    res.sendFile(path.join(clientPath, 'index.html'));
  });
}

// Error handler
app.use(errorHandler);

// Initialize
async function start() {
  initializeDatabase(sqlite);
  pruneExpiredSessions();
  await initDummyHash();
  await seedAdmin();
  seedBooks();
  resumeImportJobs();
  const server = app.listen(PORT, '0.0.0.0', () => {
    console.log(`Reading Circle server running on port ${PORT}`);
    if (!APP_USES_HTTPS) {
      console.warn(`WARNING: running without HTTPS (APP_URL is ${APP_URL}). Set APP_URL to an https:// address if the app is served over HTTPS.`);
    }
  });

  const shutdown = () => {
    server.close(() => {
      sqlite.close();
      process.exit(0);
    });
  };
  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
}

start().catch(console.error);
