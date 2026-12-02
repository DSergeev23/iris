# Iris content database

The production schema is managed by Prisma rather than hand-run SQL:

- [`../prisma/schema.prisma`](../prisma/schema.prisma) is the readable data model.
- [`../prisma/migrations/20260805120000_initial/migration.sql`](../prisma/migrations/20260805120000_initial/migration.sql) is the versioned migration for Timeweb PostgreSQL.
- [`../data/mvp-rehabilitation/manifest.json`](../data/mvp-rehabilitation/manifest.json) records the verified snapshot of the single rehabilitation scenario and its media.

Do not execute a hand-written schema in the Timeweb panel. Apply the versioned Prisma migrations with `npm run db:migrate` as an explicit deployment step when a release contains database changes. The application startup command is only `npm start`; migrations and content import do not run inside the web-container startup loop.

## Rehabilitation MVP import

The archive contains one patient scenario. The source copy in `data/mvp-rehabilitation/` has 48 screen records, eight unique videos, and two byte-identical logo images. The patient route reaches 42 screens and uses 94 original buttons. Five additional source screens remain available as auxiliary steps; the three without buttons receive a return action. The survey is displayed, but names, ratings, and comments are not sent to or stored in PostgreSQL.

1. Run `npm run import:mvp:check` to verify every copied file against the manifest and check the route and media inventory.
2. Deploy the application code and media snapshot, then run `npm run db:migrate` against the intended database.
3. Run `npm run import:mvp:apply` in an environment with `DATABASE_URL`, `S3_ENDPOINT`, `S3_REGION`, `S3_BUCKET`, `S3_ACCESS_KEY_ID`, and `S3_SECRET_ACCESS_KEY` set to the intended Timeweb resources.
4. Open `/portal` and `/admin` to verify the single published «Реабилитация» department, every screen transition, and video playback. Verify `/portal?department=early-medical-rehabilitation` if an existing QR code uses that slug.

The apply command uploads and verifies the eight videos and one logo first. It then replaces all department content in one database transaction, records the previous metadata in an audit event, verifies the resulting counts, and removes old department media objects from S3. Keep a database/S3 backup before running it: replacing the content and removing old objects is destructive. If the same verified snapshot is already installed, the command makes no changes. The reference `privacy.html` is not served because its legal text is an unapproved template.

## First administrator

The first administrator is created through a guarded one-time route:

1. Add a random `ADMIN_SETUP_TOKEN` of at least 32 characters to the Timeweb application environment.
2. Deploy the application and open `/setup` on the technical or admin domain.
3. Enter the setup token, administrator email, display name, and a password of at least 16 characters.
4. Verify that `/admin` opens and `/login` accepts the new credentials.
5. Remove `ADMIN_SETUP_TOKEN` from Timeweb and redeploy.

The setup action refuses to create a second administrator even if the route is called concurrently. `INITIAL_ADMIN_EMAIL` and `INITIAL_ADMIN_PASSWORD` are not used. There is no demo or guest access to `/admin`.

The project owner is responsible for storing the administrator email and password in the approved password manager. If access is lost, the owner must use a controlled password-reset procedure that writes a new Argon2id hash; never edit `password_hash` as plaintext in PostgreSQL.

## Data placement

| Data | Storage |
| --- | --- |
| Department names, order, publication status, texts and reference facts | PostgreSQL |
| Chief's name, bio, photo key and alt text | PostgreSQL |
| Video/PDF/image title, description, publication status and metadata | PostgreSQL |
| Photo/video/PDF file bytes and preview images | Timeweb S3 |
| Passwords, database/S3 credentials and session secrets | Timeweb environment variables |
| Patient symptoms, medical history and chat messages | Not part of this MVP |

## Timeweb S3

Keep the bucket private. The browser uploads through a five-minute presigned `PUT` URL, and the application serves private files through short-lived signed `GET` URLs.

Configure bucket CORS for these origins:

```text
https://irisadmin.ru
https://iriscare.ru
https://dsergeev23-iris-f156.twc1.net
```

Allowed methods:

```text
PUT
GET
HEAD
```

Allowed request headers should include `Content-Type`. Do not expose `S3_ACCESS_KEY_ID` or `S3_SECRET_ACCESS_KEY` in browser-visible variables: all five S3 settings remain server-side Timeweb environment variables.

Upload flow:

1. `/api/uploads/presign` checks the admin session, department, MIME type, and size.
2. The browser uploads the bytes directly to Timeweb S3 and displays progress.
3. `/api/uploads/complete` verifies the object with `HeadObject` before writing PostgreSQL metadata.
4. New media stays in `DRAFT` until the administrator publishes it.

## UI mapping

`departments` feeds the department chips on the patient portal and the selector in the admin panel. `scenarios`, `scenario_steps` and `scenario_actions` form the dynamic "Провести по шагам" flow. `media_items` provide videos, images and PDFs. The public portal reads only published records; the admin reads drafts too.
