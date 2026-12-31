import { randomUUID } from 'crypto';
import jwt from 'jsonwebtoken';
import { db, schema, sqlite } from '../db';
import { and, eq, isNull, sql } from 'drizzle-orm';
import { hashPassword, verifyPassword, validatePassword } from '../utils/password';
import { generateMagicLinkToken } from '../utils/tokens';
import { createSession, rotateSession, revokeUserSessions } from './sessions';
import { AppError } from '../middleware/error';
import { AuthUser } from '../middleware/auth';
import { JWT_SECRET, JWT_ALGORITHM } from '../config';
import { sendInvitationEmail, isSmtpConfigured, getInvitationUrl } from './email';
import { isValidUsername, isValidEmail } from '../utils/validation';

const ACCESS_TOKEN_EXPIRY = '15m';

// Usernames are unique, so a removed member gives theirs up for whoever registers next. The suffix
// can't be typed: parentheses don't pass isValidUsername.
export function removedUsername(username: string): string {
  for (let n = 1; ; n++) {
    const name = n === 1 ? `${username} (removed)` : `${username} (removed ${n})`;
    const taken = db.select({ id: schema.users.id }).from(schema.users)
      .where(sql`lower(${schema.users.username}) = lower(${name})`).get();
    if (!taken) return name;
  }
}

// A host from an imported history keeps their plain name until someone registers with it
export function releaseUsername(username: string): void {
  const holder = db.select().from(schema.users)
    .where(sql`lower(${schema.users.username}) = lower(${username})`).get();
  if (holder?.disabledAt) {
    db.update(schema.users).set({ username: removedUsername(holder.username) }).where(eq(schema.users.id, holder.id)).run();
  }
}

// tokenVersion and familyId let authenticate() reject access tokens after a revocation or logout
export function signAccessToken(user: AuthUser, tokenVersion: number, familyId: string): string {
  return jwt.sign(
    { id: user.id, username: user.username, isAdmin: user.isAdmin, isTemporary: user.isTemporary, tokenVersion, familyId },
    JWT_SECRET,
    { algorithm: JWT_ALGORITHM, expiresIn: ACCESS_TOKEN_EXPIRY },
  );
}

type UserRecord = typeof schema.users.$inferSelect;

/** What the client is told about the logged-in user. */
export function toSessionUser(user: Pick<UserRecord, 'id' | 'username' | 'email' | 'isAdmin' | 'isTemporary' | 'locale'>) {
  const { id, username, email, isAdmin, isTemporary, locale } = user;
  return { id, username, email, isAdmin, isTemporary, locale };
}

const PASSWORD_RESET_TTL_MS = 60 * 60 * 1000;

/** Replaces any unused reset link of this user with a new one, valid for an hour. */
export function createPasswordReset(userId: string): { token: string; expiresAt: string } {
  const token = generateMagicLinkToken();
  const now = new Date().toISOString();
  const expiresAt = new Date(Date.now() + PASSWORD_RESET_TTL_MS).toISOString();

  sqlite.transaction(() => {
    db.delete(schema.passwordResetTokens)
      .where(and(eq(schema.passwordResetTokens.userId, userId), isNull(schema.passwordResetTokens.usedAt)))
      .run();
    db.insert(schema.passwordResetTokens).values({ id: randomUUID(), userId, token, expiresAt, createdAt: now }).run();
  })();

  return { token, expiresAt };
}

// A5: Dummy hash for timing oracle prevention — generated fresh at startup
let DUMMY_HASH: string;
export async function initDummyHash(): Promise<void> {
  DUMMY_HASH = await hashPassword('dummy-password-for-timing-oracle');
}

export async function seedAdmin(): Promise<void> {
  const username = process.env.ADMIN_USERNAME;
  const password = process.env.ADMIN_PASSWORD;

  if (!username || !password) {
    console.log('No ADMIN_USERNAME/ADMIN_PASSWORD env vars set, skipping admin seed.');
    return;
  }

  // Any existing admin counts: the seeded admin may have been renamed since
  const existingAdmin = db.select().from(schema.users).where(eq(schema.users.isAdmin, true)).get();
  if (existingAdmin) {
    return;
  }

  const existing = db.select().from(schema.users).where(eq(schema.users.username, username)).get();
  if (existing) {
    console.warn(`No admin user exists, but "${username}" is already taken by a regular member. Skipping admin seed.`);
    return;
  }

  const now = new Date().toISOString();
  const passwordHash = await hashPassword(password);

  db.insert(schema.users).values({
    id: randomUUID(),
    username,
    email: '',
    passwordHash,
    isAdmin: true,
    isTemporary: true,
    createdAt: now,
    updatedAt: now,
  }).run();

  console.log(`Admin user "${username}" created. Please log in and complete setup.`);
}

export async function login(username: string, password: string) {
  const user = db.select().from(schema.users).where(sql`lower(${schema.users.username}) = lower(${username})`).get();

  // A5: Prevent timing oracle — always run bcrypt even if user not found
  if (!user) {
    await verifyPassword(password, DUMMY_HASH);
    throw new AppError(401, 'Invalid username or password');
  }

  const valid = await verifyPassword(password, user.passwordHash);
  if (!valid || user.disabledAt) {
    throw new AppError(401, 'Invalid username or password');
  }

  const authUser = toSessionUser(user);

  const { refreshToken, familyId } = createSession(user.id);
  const accessToken = signAccessToken(authUser, user.tokenVersion, familyId);

  return { accessToken, refreshToken, user: authUser };
}

export async function refreshAccessToken(refreshToken: string) {
  const rotated = rotateSession(refreshToken);
  if (!rotated) {
    throw new AppError(401, 'Invalid refresh token');
  }

  const user = db.select().from(schema.users).where(eq(schema.users.id, rotated.userId)).get();
  if (!user || user.disabledAt) {
    throw new AppError(401, 'User not found');
  }

  const authUser = toSessionUser(user);

  const accessToken = signAccessToken(authUser, user.tokenVersion, rotated.familyId);

  return { accessToken, refreshToken: rotated.refreshToken, user: authUser };
}

export async function setupAccount(userId: string, username: string, password: string, email: string) {
  const trimmedUsername = username.trim();
  const normalizedEmail = email.toLowerCase().trim();
  if (!isValidUsername(trimmedUsername)) {
    throw new AppError(400, 'Username must be 2-30 characters: letters, numbers, spaces, hyphens, underscores. Must start and end with a letter or number.');
  }
  if (!isValidEmail(normalizedEmail)) {
    throw new AppError(400, 'A valid email address is required');
  }
  const validationError = validatePassword(password);
  if (validationError) {
    throw new AppError(400, validationError);
  }

  // Check if username is taken by another user (case-insensitive)
  releaseUsername(trimmedUsername);
  const existingUser = db.select().from(schema.users).where(sql`lower(${schema.users.username}) = ${trimmedUsername.toLowerCase()}`).get();
  if (existingUser && existingUser.id !== userId) {
    throw new AppError(400, 'Username already taken');
  }

  // B2: Check email uniqueness
  const existingEmail = db.select().from(schema.users).where(sql`lower(${schema.users.email}) = ${normalizedEmail}`).get();
  if (existingEmail && existingEmail.id !== userId) {
    throw new AppError(400, 'Email already in use');
  }

  const now = new Date().toISOString();
  const passwordHash = await hashPassword(password);

  db.update(schema.users)
    .set({
      username: trimmedUsername,
      email: normalizedEmail,
      passwordHash,
      isTemporary: false,
      // Invalidate tokens issued before setup
      tokenVersion: sql`${schema.users.tokenVersion} + 1`,
      updatedAt: now,
    })
    .where(eq(schema.users.id, userId))
    .run();
  revokeUserSessions(userId);

  const user = db.select().from(schema.users).where(eq(schema.users.id, userId)).get();
  if (!user) throw new AppError(500, 'User not found after update');

  const authUser = toSessionUser(user);

  const { refreshToken, familyId } = createSession(user.id);
  const accessToken = signAccessToken(authUser, user.tokenVersion, familyId);

  return { accessToken, refreshToken, user: authUser };
}

const INVITATION_TTL_MS = 24 * 60 * 60 * 1000;

export interface InvitationResult {
  email: string;
  expiresAt: string;
  /** Only when no email could be sent and the admin has to share the link. */
  inviteUrl?: string;
  emailFailed?: boolean;
}

/** Mails the invitation, or hands the link back when that is not possible. */
async function deliverInvitation(
  invitation: { email: string; token: string; expiresAt: string },
  inviter: { username: string; locale: string },
): Promise<InvitationResult> {
  // The invitation exists by now. If the mail server refuses, the admin gets the link to share instead
  // of an error and an invitation nobody can use.
  let emailFailed = false;
  try {
    await sendInvitationEmail(invitation.email, invitation.token, inviter.username, inviter.locale);
  } catch (err) {
    console.error('Failed to send invitation email:', err);
    emailFailed = true;
  }

  // A4: Don't return token in API response, unless no email could be sent and the admin must share the link
  return {
    email: invitation.email,
    expiresAt: invitation.expiresAt,
    ...((emailFailed || !isSmtpConfigured()) && { inviteUrl: getInvitationUrl(invitation.token) }),
    ...(emailFailed && { emailFailed }),
  };
}

export async function createInvitation(email: string, invitedById: string): Promise<InvitationResult> {
  const normalizedEmail = email.toLowerCase().trim();

  const existingEmail = db.select().from(schema.users).where(sql`lower(${schema.users.email}) = ${normalizedEmail}`).get();
  if (existingEmail) throw new AppError(409, 'This email address already belongs to a member');

  const token = generateMagicLinkToken();
  const now = new Date().toISOString();
  const expiresAt = new Date(Date.now() + INVITATION_TTL_MS).toISOString();

  const inviter = db.select().from(schema.users).where(eq(schema.users.id, invitedById)).get();
  if (!inviter) throw new AppError(500, 'Inviter not found');

  sqlite.transaction(() => {
    // One open invitation per address: an earlier link stops working when a new one goes out
    db.delete(schema.invitations)
      .where(and(eq(schema.invitations.email, normalizedEmail), isNull(schema.invitations.usedAt)))
      .run();
    db.insert(schema.invitations).values({
      id: randomUUID(),
      email: normalizedEmail,
      token,
      invitedBy: invitedById,
      expiresAt,
      createdAt: now,
    }).run();
  })();

  return deliverInvitation({ email: normalizedEmail, token, expiresAt }, inviter);
}

/** Sends an open invitation again with a new link, valid for another day. The old link stops working. */
export async function resendInvitation(invitationId: string, resentById: string): Promise<InvitationResult> {
  const invitation = db.select().from(schema.invitations).where(eq(schema.invitations.id, invitationId)).get();
  if (!invitation) throw new AppError(404, 'Invitation not found');
  if (invitation.usedAt) throw new AppError(400, 'This invitation has already been accepted');

  const member = db.select({ id: schema.users.id }).from(schema.users)
    .where(sql`lower(${schema.users.email}) = ${invitation.email}`).get();
  if (member) throw new AppError(409, 'This email address already belongs to a member');

  const sender = db.select().from(schema.users).where(eq(schema.users.id, resentById)).get();
  if (!sender) throw new AppError(500, 'Inviter not found');

  const token = generateMagicLinkToken();
  const expiresAt = new Date(Date.now() + INVITATION_TTL_MS).toISOString();
  db.update(schema.invitations).set({ token, expiresAt }).where(eq(schema.invitations.id, invitationId)).run();

  return deliverInvitation({ email: invitation.email, token, expiresAt }, sender);
}

/** Withdraws an invitation nobody has accepted yet. Its link stops working. */
export function revokeInvitation(invitationId: string): void {
  const invitation = db.select().from(schema.invitations).where(eq(schema.invitations.id, invitationId)).get();
  if (!invitation) throw new AppError(404, 'Invitation not found');
  if (invitation.usedAt) throw new AppError(400, 'This invitation has already been accepted');
  db.delete(schema.invitations).where(eq(schema.invitations.id, invitationId)).run();
}

export async function validateInvitation(token: string) {
  const invitation = db.select().from(schema.invitations).where(eq(schema.invitations.token, token)).get();
  if (!invitation) {
    throw new AppError(404, 'Invitation not found');
  }
  if (invitation.usedAt) {
    throw new AppError(400, 'Invitation has already been used');
  }
  if (new Date(invitation.expiresAt) < new Date()) {
    throw new AppError(400, 'Invitation has expired');
  }

  const inviter = db.select().from(schema.users).where(eq(schema.users.id, invitation.invitedBy)).get();

  return {
    email: invitation.email,
    invitedByUsername: inviter?.username || 'Unknown',
  };
}

export async function registerWithInvitation(token: string, username: string, password: string, locale: 'en' | 'nl' = 'en') {
  const trimmedUsername = username.trim();
  if (!isValidUsername(trimmedUsername)) {
    throw new AppError(400, 'Username must be 2-30 characters: letters, numbers, spaces, hyphens, underscores. Must start and end with a letter or number.');
  }
  const validationError = validatePassword(password);
  if (validationError) throw new AppError(400, validationError);

  // Hash password before transaction (async operation)
  const passwordHash = await hashPassword(password);

  const now = new Date().toISOString();
  const userId = randomUUID();

  // Use a synchronous transaction to prevent TOCTOU race on invitation use
  const register = sqlite.transaction(() => {
    const invitation = db.select().from(schema.invitations).where(eq(schema.invitations.token, token)).get();
    if (!invitation) throw new AppError(404, 'Invitation not found');
    if (invitation.usedAt) throw new AppError(400, 'Invitation has already been used');
    if (new Date(invitation.expiresAt) < new Date()) throw new AppError(400, 'Invitation has expired');

    // Case-insensitive uniqueness check
    releaseUsername(trimmedUsername);
    const existingUser = db.select().from(schema.users).where(sql`lower(${schema.users.username}) = ${trimmedUsername.toLowerCase()}`).get();
    if (existingUser) throw new AppError(400, 'Username already taken');

    // A11: Normalize email on write
    const normalizedEmail = invitation.email.toLowerCase().trim();

    const existingEmail = db.select().from(schema.users).where(sql`lower(${schema.users.email}) = ${normalizedEmail}`).get();
    if (existingEmail) throw new AppError(409, 'An account with this email address already exists');

    db.insert(schema.users).values({
      id: userId,
      username: trimmedUsername,
      email: normalizedEmail,
      passwordHash,
      isAdmin: false,
      isTemporary: false,
      locale,
      createdAt: now,
      updatedAt: now,
    }).run();

    db.update(schema.invitations)
      .set({ usedAt: now })
      .where(eq(schema.invitations.id, invitation.id))
      .run();

    return normalizedEmail;
  });

  const email = register();

  const authUser = toSessionUser({ id: userId, username: trimmedUsername, email, isAdmin: false, isTemporary: false, locale });

  const { refreshToken, familyId } = createSession(userId);
  const accessToken = signAccessToken(authUser, 0, familyId);

  return { accessToken, refreshToken, user: authUser };
}
