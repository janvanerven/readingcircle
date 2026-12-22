// Runs before each test file, so it is set when the app's modules are first imported.
// Every test file gets its own module graph and therefore its own in-memory database.
Object.assign(process.env, {
  NODE_ENV: 'test',
  JWT_SECRET: 'test-access-secret-0123456789-abcdefghij',
  JWT_REFRESH_SECRET: 'test-refresh-secret-0123456789-abcdefghij',
  DATABASE_PATH: ':memory:',
  SEED_BOOKS: 'false',
  ADMIN_USERNAME: 'admin',
  ADMIN_PASSWORD: 'Admin-pass1!',
  APP_URL: 'http://localhost:3000',
  OPENLIBRARY_BASE_URL: 'http://openlibrary.invalid',
  SMTP_HOST: '',
  TRUST_PROXY: '',
});
