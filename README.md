# Reading Circle

A self-hosted book club web application for managing book selections, meetings, voting, and reading history.

It is made for a group of friends, so it stands on its own: one container with an SQLite file. It has its own accounts and needs no identity provider, database server or other container.

## Features

- **Reading List** — Add, browse, search, and filter books with read/unread status
- **Meets** — Organize book club meetings with phase-based workflow (Draft → Voting → Reading → Completed)
- **Blind Voting** — Distribute points across candidate books, with reveal, tie-break and the option to start the vote over
- **Clear Next Steps** — A meet shows what to do now, what happens next and when an email goes out. Steps that send an email or can't be undone ask first
- **Reminders** — Whoever hasn't voted after 3 days gets one email, and the host can send a reminder at any time
- **Profile Pictures** — Members can upload a picture of themselves
- **Import of Past Meets** — Paste an old list from a spreadsheet, settle unknown names, and it becomes the history of the circle
- **Technical Admin** — The mail server and other technical settings are set in the app, with a one-time backup code from the server
- **Availability Polling** — Members vote on proposed dates
- **Top 5 Rankings** — After each meet, members rank their favourite books read so far. The group ranking counts every member once, with the list they handed in last
- **Invite-Only Access** — Admin invites members via email with magic link registration, and can send an open invitation again or withdraw it
- **Comments** — Members comment on books, and can edit or delete what they wrote
- **User Management** — Admin can promote/demote admins and manage members
- **Stats** — Meets per year, who hosted, books read per member, and where the books read come from
- **Help** — A short tutorial for every page; the help button opens it at the page you are on
- **Light and Dark Theme** — Follows the device or a choice made in Settings, with compact or roomy controls; fonts are served by the app itself

## Tech Stack

| Layer | Technology |
|-------|-----------|
| Backend | Node.js, Express, TypeScript |
| Frontend | React, TypeScript, Vite, Tailwind CSS |
| Database | SQLite (via Drizzle ORM) |
| Auth | JWT (access + refresh tokens), bcrypt |
| Email | Nodemailer (SMTP) |
| Container | Docker (multi-stage build) |

## Environment Variables

| Variable | Required | Default | Description |
|----------|----------|---------|-------------|
| `JWT_SECRET` | **Yes** | — | Secret key for signing JWT access tokens. Use a long random string. |
| `JWT_REFRESH_SECRET` | **Yes** | — | Secret key for deriving refresh tokens. Use a different long random string. |
| `ADMIN_USERNAME` | **Yes** | — | Username for the initial admin account (created on first startup). |
| `ADMIN_PASSWORD` | **Yes** | — | Password for the initial admin account. Must meet password requirements (8+ chars, upper, lower, number, special). |
| `DATABASE_PATH` | No | `/app/data/readingcircle.db` | Path to the SQLite database file inside the container. |
| `PORT` | No | `3000` | Port the server listens on. |
| `NODE_ENV` | No | `production` (set by the Docker image) | Set to `development` for local development. Any other value requires `JWT_SECRET` and `JWT_REFRESH_SECRET` to be set. |
| `TRUST_PROXY` | No | `loopback` | Express trust-proxy setting. Set to `1` when running behind a single reverse proxy such as Traefik or nginx in Docker, so rate limiting sees real client IPs. |
| `APP_URL` | No | `http://localhost:3000` | Public URL of the application (used in emails). Its scheme matters: with `https://` the login cookie is HTTPS-only and HSTS is on; with `http://` these are off so the app works on a plain-HTTP LAN. Always set it to your `https://` address when serving over HTTPS. |
| `APP_TIMEZONE` | No | server time zone (UTC in the Docker image) | Time zone for dates in emails, for example `Europe/Amsterdam`. In the browser every member sees dates in their own time zone. |
| `SMTP_HOST` | No | — | SMTP server hostname for sending emails. The mail server can also be set in the app, see [Technical settings](#technical-settings). |
| `SMTP_PORT` | No | `587` | SMTP server port. |
| `SMTP_SECURE` | No | `false` | Set to `true` for port 465 (SSL), `false` for STARTTLS. |
| `SMTP_USER` | No | — | SMTP authentication username. |
| `SMTP_PASS` | No | — | SMTP authentication password. |
| `SMTP_FROM` | No | — | Sender email address for outgoing emails. |

> **Note:** What is saved under Technical settings wins over `APP_URL`, `APP_TIMEZONE` and the `SMTP_*` variables, also after a restart. `APP_URL` still decides whether the login cookie is HTTPS-only.
>
> If SMTP is not configured, or the mail server refuses an invitation, the admin page shows a copyable invite link after creating the invitation.

## Quick Start with Docker

### Using `docker run`

```bash
docker run -d \
  --name readingcircle \
  -p 3000:3000 \
  -v readingcircle-data:/app/data \
  -e JWT_SECRET="your-random-secret-here" \
  -e JWT_REFRESH_SECRET="your-random-refresh-secret-here" \
  -e ADMIN_USERNAME="admin" \
  -e ADMIN_PASSWORD="MyP@ssw0rd!" \
  -e APP_URL="http://localhost:3000" \
  jvanerven/readingcircle:latest
```

### Using Docker Compose

A commented example with all common options is in [`docker-compose.example.yml`](docker-compose.example.yml). The minimal version:

Create a `docker-compose.yml`:

```yaml
services:
  readingcircle:
    image: jvanerven/readingcircle:latest
    container_name: readingcircle
    restart: unless-stopped
    ports:
      - "3000:3000"
    volumes:
      - readingcircle-data:/app/data
    environment:
      - JWT_SECRET=your-random-secret-here
      - JWT_REFRESH_SECRET=your-random-refresh-secret-here
      - ADMIN_USERNAME=admin
      - ADMIN_PASSWORD=MyP@ssw0rd!
      - APP_URL=http://localhost:3000

volumes:
  readingcircle-data:
```

Then run:

```bash
docker compose up -d
```

### Behind a Reverse Proxy (Traefik example)

```yaml
services:
  readingcircle:
    image: jvanerven/readingcircle:latest
    container_name: readingcircle
    restart: unless-stopped
    volumes:
      - readingcircle-data:/app/data
    environment:
      - JWT_SECRET=your-random-secret-here
      - JWT_REFRESH_SECRET=your-random-refresh-secret-here
      - ADMIN_USERNAME=admin
      - ADMIN_PASSWORD=MyP@ssw0rd!
      - APP_URL=https://readingcircle.example.com
      - TRUST_PROXY=1
    labels:
      - "traefik.enable=true"
      - "traefik.http.routers.readingcircle.rule=Host(`readingcircle.example.com`)"
      - "traefik.http.routers.readingcircle.entrypoints=websecure"
      - "traefik.http.routers.readingcircle.tls.certresolver=letsencrypt"
      - "traefik.http.services.readingcircle.loadbalancer.server.port=3000"
    networks:
      - traefik

volumes:
  readingcircle-data:

networks:
  traefik:
    external: true
```

## First Login

1. Open the app at your configured URL (default: `http://localhost:3000`)
2. Log in with the `ADMIN_USERNAME` and `ADMIN_PASSWORD` you configured
3. Complete the first-time setup (set a new password and email)
4. Invite other members from the Members page

## Technical settings

The mail server, the automatic reminders, the address in emails and their time zone are set in the browser, by the Technical Admin. There is no account for that: whoever can reach the server asks it for a backup code.

```bash
docker exec readingcircle backup-code
```

Enter the code at `/technical` (there is a link on the login page). A code works once, for 10 minutes, and opens the settings for an hour. Ordinary admins can't open them, because whoever controls the mail server can receive everyone's reset links.

After saving a mail server, send a test email from the same page. The password is stored in the database, is never shown again, and is left out of the database download.

## When the app sends email

| Email | When | To |
|-------|------|----|
| Invitation | An admin invites someone or sends the invitation again | That person |
| Password reset | Someone asks for it on the login page | That member |
| Voting is open | The host starts the vote for the first time | All members |
| Reminder | Once, 3 days after the vote opened (1 to 14 days, or off), and whenever the host sends one (at most once an hour) | Members who still have to vote or fill in dates |
| The chosen book | The host starts reading | All members |

The automatic reminder waits another day if the host has just sent one by hand. Votes that were already open when you upgraded count from the moment of the upgrade.

## Forgotten passwords

With SMTP configured, members reset their own password through "Forgot your password?" on the login page.

Without SMTP, or when a member no longer has access to their email address, an admin makes a reset link on the Admin page (the key icon next to the member) and passes it on. The link works once and expires after an hour. Members change their email address themselves under Settings.

If no admin can log in, make the link on the server:

```bash
docker exec -u appuser readingcircle node server/dist/scripts/reset-link.js <username>
```

## Seeding and importing books

### Default books on first startup

If a seed file exists, a new installation starts with the books in it. The file is applied once, only while the reading list is empty, and needs no network access. The books are added in the name of the first admin.

The default location is `server/seed/books.csv` (`/app/server/seed/books.csv` in the container). It is part of the image if it is there when the image is built; you can also mount your own file. See [`server/seed/README.md`](server/seed/README.md) for the columns.

| Variable | Default | Description |
|----------|---------|-------------|
| `SEED_BOOKS_FILE` | `server/seed/books.csv` | Path to the CSV file with default books. |
| `SEED_BOOKS` | — | Set to `false` to start with an empty reading list. |

Rows without an author are not seeded. Use the import below for those.

### Importing a list of titles

Admins can import a CSV file on the Admin page, up to 500 rows at a time. Only `title` is required:

1. The server looks each row up on [Open Library](https://openlibrary.org) in the background, at most one request per second, and fills in missing details such as author, year and cover. Values from your file are never overwritten. You can leave the page; an import also continues after a server restart.
2. When all rows are done, you review the result: correct details, choose between candidates (this replaces the title and author), or skip rows. Books that are already on the list are marked as duplicates.
3. Only after you confirm are the matched rows added to the reading list.

This needs outgoing access to `openlibrary.org`. Set `OPENLIBRARY_BASE_URL` to use a mirror.

### Importing past meets

On the Admin page, under **Import past meets**, paste your old list or upload a CSV file, up to 500 meets at a time. Cells copied straight from a spreadsheet work too.

```csv
date;host;book;author;location
12-3-2019;Sanne;Stoner;John Williams;At home
2019-06-20 20:00;Piet;The Vegetarian;Han Kang;
```

Only the host and the book are needed. Dutch column names (`datum`, `host`, `boek`, `auteur`, `locatie`) and Dutch dates such as `12 maart 2019` are understood, and a date without a time becomes 19:00.

Nothing is imported until you confirm. First you see the whole list and settle what the app could not match:

- a host who is not a member: choose the member who is meant, or keep the name as a former member without an account;
- a book that is not on the reading list: add it with its author, or choose the book it really is;
- a date the app can't read: fill it in, or leave the meet out.

Imported meets are completed right away and no email goes out. They can't be deleted in the app, so download the database first if you want a way back.

### Importing past Top 5 lists

Do this after the meets: a Top 5 belongs to a meet, and can only hold books the circle has read. Under **Import past Top 5 lists**, paste the lists the way you kept them, up to 1000 at a time:

```csv
date;member;1;2;3;4;5
12-3-2019;Sanne;Stoner;Emma;Pachinko;Max Havelaar;The Vegetarian
```

A column per member with the places 1 to 5 as lines, or a line per book with `member;rank;book`, works too. The date may also be a year (its last meet) or the book of the meet. Lists without any of these go to the latest meet, unless you choose another one. Titles don't have to match exactly; what the app can't place, you choose from a list.

Every member counts once in the group ranking, with the list for their latest meet. A list that is already in the app stays, unless you choose to replace it.

## Data Persistence

The SQLite database is stored at `/app/data/readingcircle.db` inside the container. Mount a volume to `/app/data` to persist data across container restarts and upgrades.

### Backup and restore

Admins download a copy of the whole database on the Admin page (**Download database**). The copy is taken while the app keeps running. It contains the members with their hashed passwords, so keep it private. Logins, unused invitations, unused reset links and the password of the mail server are left out; after a restore, enter that password again under Technical settings.

To restore, stop the container, replace `readingcircle.db` in the data volume with the downloaded file, delete `readingcircle.db-wal` and `readingcircle.db-shm` if they are there, and start the container again. Everyone has to log in again.

The JSON download on the same page is a readable overview of books, meets and Top 5 lists. The app cannot be restored from it.

## Building from Source

```bash
git clone https://github.com/janvanerven/readingcircle.git
cd readingcircle
npm install
npm run build
npm start
```

For development with hot reload:

```bash
npm run dev
```

## Development

```bash
npm ci
npm run dev        # server and client with reload
npm run lint       # ESLint (correctness rules only, no formatting)
npm run typecheck  # includes the test files
npm test           # Vitest; in-memory database, no network access needed
```

Tests live in `shared/test/`, `server/test/` and `client/test/`. The client tests run in jsdom against a stubbed `fetch`.

## CI/CD

The repository includes a GitHub Actions workflow (`.github/workflows/docker-publish.yml`) that automatically builds and pushes multi-architecture Docker images (linux/amd64 and linux/arm64) to Docker Hub on every push to `main` or when a version tag is created.

### Required GitHub Secrets

| Secret | Description |
|--------|-------------|
| `DOCKERHUB_USERNAME` | Your Docker Hub username |
| `DOCKERHUB_TOKEN` | A Docker Hub access token ([create one here](https://hub.docker.com/settings/security)) |

## License

MIT. See [LICENSE](LICENSE).
