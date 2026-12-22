# Default books

Put a `books.csv` in this folder to fill an empty reading list on first startup. The file is optional: without it the app starts with no books.

```csv
title,author,year,country,originalLanguage,type,introduction,coverUrl
Max Havelaar,Multatuli,1860,Netherlands,Dutch,Novel,,
The Trial,Franz Kafka,1925,Czechoslovakia,German,Novel,"An arrest, without a charge.",
```

- The first line must hold the column names. Their order does not matter, and `,` and `;` both work as separator.
- `title` and `author` are required. Rows without an author are skipped (see the server log): import those from the Admin page instead, which looks the author up.
- `year`, `country`, `originalLanguage`, `type`, `introduction` and `coverUrl` are optional.
- `type` must be one of: Novel, Play, Story collection, Poem collection, Epic.
- `coverUrl` must start with `https://covers.openlibrary.org/`.

The file is applied once, and only while there are no books yet. No network access is needed. See "Seeding and importing books" in the main README for the settings.
