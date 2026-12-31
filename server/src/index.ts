import 'dotenv/config';
import { APP_URL, APP_USES_HTTPS } from './config';
import { createApp } from './app';
import { seedAdmin, initDummyHash } from './services/auth';
import { pruneExpiredSessions } from './services/sessions';
import { resumeImportJobs } from './services/importJobs';
import { discardBackupCode } from './services/backupCode';
import { startReminders } from './services/reminders';
import { seedBooks } from './services/seedBooks';
import { initializeDatabase } from './db/init';
import { sqlite } from './db';

const app = createApp();
const PORT = parseInt(process.env.PORT || '3000', 10);

// Initialize
async function start() {
  initializeDatabase(sqlite);
  discardBackupCode();
  pruneExpiredSessions();
  await initDummyHash();
  await seedAdmin();
  seedBooks();
  resumeImportJobs();
  const stopReminders = startReminders();
  const server = app.listen(PORT, '0.0.0.0', (error) => {
    // Express 5 reports listen errors (e.g. port in use) here instead of throwing
    if (error) throw error;
    console.log(`Reading Circle server running on port ${PORT}`);
    console.log('Technical settings such as the mail server are at /technical. Run "backup-code" on the server for a code.');
    if (!APP_USES_HTTPS) {
      console.warn(`WARNING: running without HTTPS (APP_URL is ${APP_URL}). Set APP_URL to an https:// address if the app is served over HTTPS.`);
    }
  });

  const shutdown = () => {
    stopReminders();
    server.close(() => {
      sqlite.close();
      process.exit(0);
    });
  };
  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
}

start().catch(console.error);
