# Reading Circle

A self-hosted book club web application for managing book selections, meetings, voting, and reading history.

## Features

- **Reading List** — Add, browse, search, and filter books with read/unread status
- **Meets** — Organize book club meetings with phase-based workflow (Draft → Voting → Reading → Completed)
- **Blind Voting** — Distribute points across candidate books, with reveal, tie-break and the option to start the vote over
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
| `SMTP_HOST` | No | — | SMTP server hostname for sending invitation emails. |
| `SMTP_PORT` | No | `587` | SMTP server port. |
| `SMTP_SECURE` | No | `false` | Set to `true` for port 465 (SSL), `false` for STARTTLS. |
| `SMTP_USER` | No | — | SMTP authentication username. |
| `SMTP_PASS` | No | — | SMTP authentication password. |
| `SMTP_FROM` | No | — | Sender email address for outgoing emails. |

> **Note:** If SMTP is not configured, or the mail server refuses an invitation, the admin page shows a copyable invite link after creating the invitation.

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

### With SMTP (email invitations)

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
      - APP_URL=https://readingcircle.example.com
      - SMTP_HOST=smtp.gmail.com
      - SMTP_PORT=587
      - SMTP_SECURE=false
      - SMTP_USER=your-email@gmail.com
      - SMTP_PASS=your-app-password
      - SMTP_FROM=your-email@gmail.com

volumes:
  readingcircle-data:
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

## Data Persistence

The SQLite database is stored at `/app/data/readingcircle.db` inside the container. Mount a volume to `/app/data` to persist data across container restarts and upgrades.

### Backup and restore

Admins download a copy of the whole database on the Admin page (**Download Database**). The copy is taken while the app keeps running. It contains the members with their hashed passwords, so keep it private. Logins, unused invitations and unused reset links are left out.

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
