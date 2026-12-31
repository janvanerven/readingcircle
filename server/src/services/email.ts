import nodemailer, { type Transporter } from 'nodemailer';
import type { VotingTask } from '@readingcircle/shared';
import { getGeneralSettings, getMailServer } from './settings';

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

// Subjects are plain text: no HTML escaping, only prevent header injection
function sanitizeSubject(str: string): string {
  return str.replace(/[\r\n]+/g, ' ');
}

export function isSmtpConfigured(): boolean {
  return !!getMailServer();
}

// A Technical Admin can change the mail server while the app runs, so the connection is kept
// only for as long as the settings it was made with
let transport: { settings: string; transporter: Transporter } | null = null;

function getTransporter(): Transporter {
  const server = getMailServer();
  const settings = JSON.stringify(server);
  if (transport?.settings !== settings) {
    if (!server) console.warn('SMTP not configured - emails will be logged to console');
    transport = {
      settings,
      transporter: server
        ? nodemailer.createTransport({
          host: server.host,
          port: server.port,
          secure: server.secure,
          ...(server.user && { auth: { user: server.user, pass: server.pass } }),
          // Someone may be waiting for the answer
          connectionTimeout: 15_000,
          greetingTimeout: 15_000,
        })
        : nodemailer.createTransport({ jsonTransport: true }),
    };
  }
  return transport.transporter;
}

export function getInvitationUrl(token: string): string {
  return `${getGeneralSettings().appUrl}/join/${token}`;
}

export function getPasswordResetUrl(token: string): string {
  return `${getGeneralSettings().appUrl}/reset-password/${token}`;
}

const getMeetUrl = (meetId: string) => `${getGeneralSettings().appUrl}/meets/${meetId}`;

const emailStrings: Record<string, Record<string, string>> = {
  en: {
    appTitle: 'Reading Circle',
    // Invitation
    inviteSubject: '{{name}} invited you to Reading Circle',
    inviteGreeting: 'Hello! <strong>{{name}}</strong> has invited you to join their Reading Circle.',
    inviteAction: 'Click the button below to create your account and start exploring books together.',
    inviteButton: 'Join the Circle',
    inviteExpiry: "This invitation expires in 24 hours. If the button doesn't work, copy and paste this URL:",
    // Password reset
    resetSubject: 'Reset your Reading Circle password',
    resetBody: 'We received a request to reset your password. Click the button below to choose a new password.',
    resetButton: 'Reset Password',
    resetExpiry: "This link expires in 1 hour. If you didn't request this, you can safely ignore this email.<br>If the button doesn't work, copy and paste this URL:",
    // Voting
    votingSubject: 'Voting is open: {{label}}',
    votingMeetLabel: 'the meet hosted by {{host}}',
    votingOpen: 'Voting is now open for <strong>{{label}}</strong>!',
    votingCandidates: 'The candidates are:',
    votingCta: 'Head over to the meet page to cast your votes.',
    votingButton: 'Vote Now',
    // Book selected
    bookSelectedSubject: '{{title}} has been selected!',
    bookSelectedBody: 'The winner has been chosen! Our next read is:',
    bookSelectedDate: 'The meet is scheduled for <strong>{{date}}</strong>.',
    bookSelectedHappy: 'Happy reading!',
    bookSelectedButton: 'View Meet',
    // Reminder
    reminderSubject: 'Reminder: your vote for {{label}}',
    reminderBody: 'Voting for <strong>{{label}}</strong> is still open, and the circle is waiting for you. You still have to:',
    reminderTask_books: 'share out your points over the books',
    reminderTask_dates: 'say which dates suit you',
    reminderWhy: 'You get this email because you have not finished voting. The host can close the vote at any time.',
    reminderButton: 'Vote Now',
    // Test
    testSubject: 'Reading Circle can send email',
    testBody: 'This is a test message. The mail server works, and the circle will get its emails.',
    testButton: 'Open Reading Circle',
    // Common
    urlFallback: "If the button doesn't work, copy and paste this URL:",
    by: 'by',
  },
  nl: {
    appTitle: 'Reading Circle',
    // Invitation
    inviteSubject: '{{name}} heeft je uitgenodigd voor de Reading Circle',
    inviteGreeting: 'Hallo! <strong>{{name}}</strong> heeft je uitgenodigd om lid te worden van de Reading Circle.',
    inviteAction: 'Klik op de knop hieronder om je account aan te maken en samen boeken te ontdekken.',
    inviteButton: 'Word lid',
    inviteExpiry: 'Deze uitnodiging verloopt na 24 uur. Als de knop niet werkt, kopieer en plak deze URL:',
    // Password reset
    resetSubject: 'Reset je Reading Circle-wachtwoord',
    resetBody: 'We hebben een verzoek ontvangen om je wachtwoord te resetten. Klik op de knop hieronder om een nieuw wachtwoord te kiezen.',
    resetButton: 'Wachtwoord resetten',
    resetExpiry: 'Deze link verloopt na 1 uur. Als je dit niet hebt aangevraagd, kun je deze e-mail veilig negeren.<br>Als de knop niet werkt, kopieer en plak deze URL:',
    // Voting
    votingSubject: 'Stemmen geopend: {{label}}',
    votingMeetLabel: 'de bijeenkomst bij {{host}}',
    votingOpen: 'Het stemmen is geopend voor <strong>{{label}}</strong>!',
    votingCandidates: 'De kandidaten zijn:',
    votingCta: 'Ga naar de bijeenkomstpagina om je stem uit te brengen.',
    votingButton: 'Stem nu',
    // Book selected
    bookSelectedSubject: '{{title}} is geselecteerd!',
    bookSelectedBody: 'De winnaar is gekozen! Ons volgende boek is:',
    bookSelectedDate: 'De bijeenkomst is gepland op <strong>{{date}}</strong>.',
    bookSelectedHappy: 'Veel leesplezier!',
    bookSelectedButton: 'Bekijk bijeenkomst',
    // Reminder
    reminderSubject: 'Herinnering: je stem voor {{label}}',
    reminderBody: 'De stemming voor <strong>{{label}}</strong> is nog open en de kring wacht op jou. Je moet nog:',
    reminderTask_books: 'je punten verdelen over de boeken',
    reminderTask_dates: 'aangeven welke data je kunt',
    reminderWhy: 'Je krijgt deze e-mail omdat je nog niet klaar bent met stemmen. De host kan de stemming op elk moment sluiten.',
    reminderButton: 'Stem nu',
    // Test
    testSubject: 'Reading Circle kan e-mail versturen',
    testBody: 'Dit is een testbericht. De mailserver werkt en de kring krijgt de e-mails.',
    testButton: 'Open Reading Circle',
    // Common
    urlFallback: 'Als de knop niet werkt, kopieer en plak deze URL:',
    by: 'door',
  },
};

function t(locale: string, key: string, vars?: Record<string, string>): string {
  const strings = emailStrings[locale] || emailStrings.en!;
  let text = strings[key] || emailStrings.en![key] || key;
  if (vars) {
    for (const [k, v] of Object.entries(vars)) {
      text = text.replace(new RegExp(`\\{\\{${k}\\}\\}`, 'g'), () => v);
    }
  }
  return text;
}

/** A stored meet date as people read it, e.g. "Saturday 7 March 2026 at 19:30 CET". */
export function formatMeetDate(isoString: string, locale: string): string {
  const date = new Date(isoString);
  if (isNaN(date.getTime())) return isoString;
  return new Intl.DateTimeFormat(locale === 'nl' ? 'nl-NL' : 'en-GB', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: getGeneralSettings().timeZone,
    timeZoneName: 'short',
  }).format(date);
}

// The app's own colours, written out: mail programs know no style sheets or variables
const COLOR = { primary: '#79263F', text: '#21262B', muted: '#58616B', line: '#DEDFDF', page: '#FDFDFB', tint: '#F2E9EC' };
const FONT = "'Lato', 'Segoe UI', Helvetica, Arial, sans-serif";

/** A paragraph. The text is HTML: escape what people typed. */
const paragraph = (html: string) =>
  `<p style="color: ${COLOR.text}; font-size: 16px; line-height: 1.55; margin: 0 0 16px;">${html}</p>`;

const list = (items: string[]) =>
  `<ul style="padding-left: 20px; margin: 0 0 16px; color: ${COLOR.text}; font-size: 16px; line-height: 1.7;">${items.map(item => `<li>${item}</li>`).join('')}</ul>`;

interface Email {
  to: string;
  subject: string;
  locale: string;
  body: string;
  button: { url: string; label: string };
  /** The small print above the written-out link */
  footer: string;
}

/** Puts a message in the one layout all emails share, and sends it. */
async function deliver({ to, subject, locale, body, button, footer }: Email): Promise<void> {
  const url = escapeHtml(button.url);
  const html = `
    <div style="background: ${COLOR.page}; padding: 32px 16px; font-family: ${FONT};">
      <div style="max-width: 560px; margin: 0 auto;">
        <p style="color: ${COLOR.primary}; font-size: 22px; font-weight: bold; margin: 0 0 16px;">${t(locale, 'appTitle')}</p>
        <div style="background: #FFFFFF; border: 1px solid ${COLOR.line}; border-radius: 10px; padding: 28px;">
          ${body}
          <p style="margin: 24px 0;">
            <a href="${url}" style="display: inline-block; background: ${COLOR.primary}; color: #FFFFFF; padding: 12px 24px; border-radius: 6px; text-decoration: none; font-size: 16px; font-weight: bold;">${button.label}</a>
          </p>
          <p style="color: ${COLOR.muted}; font-size: 13px; line-height: 1.5; margin: 0;">
            ${footer}<br><a href="${url}" style="color: ${COLOR.primary}; word-break: break-all;">${url}</a>
          </p>
        </div>
      </div>
    </div>
  `;

  const server = getMailServer();
  const result = await getTransporter().sendMail({
    from: server?.from ?? 'noreply@readingcircle.local',
    to,
    subject: sanitizeSubject(subject),
    html,
  });

  // Nothing was really sent; say so, but only in development because the link opens an account
  if (!server && process.env.NODE_ENV !== 'production') {
    const parsed = JSON.parse(result.message);
    console.log('Email would be sent:', { to: parsed.to, subject: parsed.subject, link: button.url });
  }
}

export async function sendInvitationEmail(email: string, token: string, inviterName: string, locale = 'en'): Promise<void> {
  await deliver({
    to: email,
    locale,
    subject: t(locale, 'inviteSubject', { name: inviterName }),
    body: paragraph(t(locale, 'inviteGreeting', { name: escapeHtml(inviterName) })) + paragraph(t(locale, 'inviteAction')),
    button: { url: getInvitationUrl(token), label: t(locale, 'inviteButton') },
    footer: t(locale, 'inviteExpiry'),
  });
}

export async function sendPasswordResetEmail(email: string, token: string, locale = 'en'): Promise<void> {
  await deliver({
    to: email,
    locale,
    subject: t(locale, 'resetSubject'),
    body: paragraph(t(locale, 'resetBody')),
    button: { url: getPasswordResetUrl(token), label: t(locale, 'resetButton') },
    footer: t(locale, 'resetExpiry'),
  });
}

export async function sendVotingOpenedEmail(
  email: string,
  hostUsername: string,
  meetId: string,
  candidates: { title: string; author: string }[],
  locale = 'en',
): Promise<void> {
  const books = candidates.map(c => `<strong>${escapeHtml(c.title)}</strong> ${t(locale, 'by')} ${escapeHtml(c.author)}`);
  await deliver({
    to: email,
    locale,
    subject: t(locale, 'votingSubject', { label: t(locale, 'votingMeetLabel', { host: hostUsername }) }),
    body: paragraph(t(locale, 'votingOpen', { label: t(locale, 'votingMeetLabel', { host: escapeHtml(hostUsername) }) }))
      // A meet can also be about the date alone
      + (books.length > 0 ? paragraph(t(locale, 'votingCandidates')) + list(books) : '')
      + paragraph(t(locale, 'votingCta')),
    button: { url: getMeetUrl(meetId), label: t(locale, 'votingButton') },
    footer: t(locale, 'urlFallback'),
  });
}

export async function sendVotingReminderEmail(
  email: string,
  hostUsername: string,
  meetId: string,
  tasks: VotingTask[],
  locale = 'en',
): Promise<void> {
  await deliver({
    to: email,
    locale,
    subject: t(locale, 'reminderSubject', { label: t(locale, 'votingMeetLabel', { host: hostUsername }) }),
    body: paragraph(t(locale, 'reminderBody', { label: t(locale, 'votingMeetLabel', { host: escapeHtml(hostUsername) }) }))
      + list(tasks.map(task => t(locale, `reminderTask_${task}`)))
      + paragraph(t(locale, 'reminderWhy')),
    button: { url: getMeetUrl(meetId), label: t(locale, 'reminderButton') },
    footer: t(locale, 'urlFallback'),
  });
}

export async function sendBookSelectedEmail(
  email: string,
  bookTitle: string,
  bookAuthor: string,
  meetDate: string | null,
  meetId: string,
  locale = 'en',
): Promise<void> {
  const book = `
    <div style="text-align: center; margin: 0 0 16px; padding: 20px; background: ${COLOR.tint}; border-radius: 6px;">
      <p style="color: ${COLOR.primary}; font-size: 22px; font-weight: bold; margin: 0;">${escapeHtml(bookTitle)}</p>
      <p style="color: ${COLOR.muted}; font-size: 16px; margin: 6px 0 0;">${t(locale, 'by')} ${escapeHtml(bookAuthor)}</p>
    </div>`;
  await deliver({
    to: email,
    locale,
    subject: t(locale, 'bookSelectedSubject', { title: bookTitle }),
    body: paragraph(t(locale, 'bookSelectedBody')) + book
      + (meetDate ? paragraph(t(locale, 'bookSelectedDate', { date: escapeHtml(formatMeetDate(meetDate, locale)) })) : '')
      + paragraph(t(locale, 'bookSelectedHappy')),
    button: { url: getMeetUrl(meetId), label: t(locale, 'bookSelectedButton') },
    footer: t(locale, 'urlFallback'),
  });
}

/** Shows the Technical Admin that the mail server works. */
export async function sendTestEmail(to: string, locale = 'en'): Promise<void> {
  await deliver({
    to,
    locale,
    subject: t(locale, 'testSubject'),
    body: paragraph(t(locale, 'testBody')),
    button: { url: getGeneralSettings().appUrl, label: t(locale, 'testButton') },
    footer: t(locale, 'urlFallback'),
  });
}
