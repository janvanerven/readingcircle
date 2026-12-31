# Reading Circle

A book club app for a group of friends: people outside the household, on their own devices.

## Stands on its own

This app deliberately does not follow `janvanerven/principles`. In particular:

- No Authentik, Kluzo or other shared service, and no second container. The app has its own accounts, and one container with an SQLite file is the whole installation.
- Do not bring such dependencies in, and do not report their absence as a shortcoming.

The Technical Admin does work as in the other apps: a one-time backup code from the server opens `/technical`. See `server/src/services/backupCode.ts`.

## Rules for changes

- A step that sends email says so before the click, and to whom (`MailNote`). A step that sends none says that too when people might expect one.
- Anything that can't be undone, or that others notice, asks first (`useConfirm`): the buttons repeat the action ("Delete book" / "Keep book").
- Texts are in `client/src/i18n/en.json` and `nl.json`, always both. Sentence case, British English, je/jij in Dutch.
- Loading uses `Loading` with a design system character. No witches and no grim mode.
- Settings saved in the app win over environment variables (`server/src/services/settings.ts`).
- Ordinary admins must not reach the mail server settings: whoever controls those can receive reset links.

## Commands

`npm run build`, `npm test`, `npx eslint .`, and per workspace `npm run backup-code -w server`.
