// Prints a link with which a member can choose a new password. For when nobody can log in
// to make one from the Admin page:
//   docker exec <container> node server/dist/scripts/reset-link.js <username>
import 'dotenv/config';
import { sql } from 'drizzle-orm';
import { db, schema, sqlite } from '../db';
import { initializeDatabase } from '../db/init';
import { createPasswordReset } from '../services/auth';
import { getPasswordResetUrl } from '../services/email';

const username = process.argv.slice(2).join(' ').trim();
if (!username) {
  console.error('Usage: reset-link <username>');
  process.exit(1);
}

initializeDatabase(sqlite);
const user = db.select().from(schema.users)
  .where(sql`lower(${schema.users.username}) = ${username.toLowerCase()}`).get();
if (!user || user.disabledAt) {
  console.error(`No member called "${username}".`);
  process.exit(1);
}

const { token, expiresAt } = createPasswordReset(user.id);
console.log(`Reset link for ${user.username}, valid until ${expiresAt}:`);
console.log(getPasswordResetUrl(token));
