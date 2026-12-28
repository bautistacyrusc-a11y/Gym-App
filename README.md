# Gym log

A mobile-first training log with a full-body 3D muscle atlas. React, TypeScript and Vite in front, Supabase Auth and PostgreSQL behind, Three.js loaded only when the atlas is opened. The log works offline and syncs later.

![Today](docs/screenshots/today.png)

More: [active session](docs/screenshots/workout.png), [atlas](docs/screenshots/atlas.png), [settings](docs/screenshots/settings.png).

## Set up

You need Node 22 or later and Docker.

```sh
npm ci
npm run db:start          # local Supabase: applies migrations and seeds, prints the URL and keys
cp .env.example .env.local # fill in the URL and the publishable key, never a secret key
npm run dev               # http://localhost:5173
```

| Command                 | What it does                                                                                            |
| ----------------------- | ------------------------------------------------------------------------------------------------------- |
| `npm run db:reset`      | Rebuilds the local database from `supabase/migrations` and `supabase/seed.sql`. **Deletes local data.** |
| `npm run db:seed:build` | Regenerates the seed from `data/`. The seed can be applied repeatedly.                                  |
| `npm run db:types`      | Regenerates the database types after a migration.                                                       |

## Check

```sh
npm run format:check && npm run lint && npm run typecheck
npm test                  # unit tests
npm run atlas:check       # model files against the muscle list and manifest
npm run test:db           # access rules and sync, needs the local database
npm run build && npm run test:e2e   # browser tests on the production build, needs the local database
```

Database tests refuse to run against anything but a local stack, and every test creates its own accounts at `example.com`.
Browser tests use Chromium. On a new machine run `npx playwright install chromium` once. Port 4173 must be free, or already serve the latest build.

## Look

Dark first, with a light theme in Settings. Type is Figtree, Anton for banners and Doto for large figures, all self-hosted. The banners and exercise pictures in `public/art` are renders of the atlas model. `npm run atlas:art` redraws them and `npm run icons:build` redraws the app icons.

## Atlas assets

The shipped files are in `public/atlas`, with source, authors, license, attribution and modifications in `manifest.json`. The model is adapted from [Z-Anatomy](https://github.com/LluisV/Z-Anatomy/tree/PC-Version) and BodyParts3D and stays under **CC BY-SA 4.0**, separately from the application code.

To rebuild it, clone the source at the commit named in the manifest, install Blender's Python module (`pip install bpy numpy pillow`), then:

```sh
ATLAS_SOURCE=/path/to/fbx/folder npm run atlas:build
npm run atlas:optimize && npm run atlas:compare && npm run atlas:check
```

- [Coverage inventory](docs/atlas/coverage.md), including missing and grouped muscles
- [Comparison with the source](docs/atlas/source-comparison.jpg), front, side and back

Load time from opening the page to a visible model, median of three runs, no cache, headless Chromium with software rendering on a 4-core cloud machine:

| Level  | Size    | Local, no limit | 10 Mbps, 40 ms |
| ------ | ------- | --------------- | -------------- |
| Mobile | 1.50 MB | 0.07 s          | 1.7 s          |
| Full   | 3.05 MB | 0.09 s          | 3.1 s          |

These are not measurements from a phone.

## Deploy

Nothing here deploys by itself.

1. Create a Supabase project, link it with `npx supabase link`, then run `npx supabase db push --include-seed`.
2. In Auth, set the site URL, allow `https://your-domain/**` as a redirect, turn on email confirmation and configure an SMTP sender.
3. Host the app. On **Cloudflare Workers**, connect this repository with the deploy command `npx wrangler deploy`. `wrangler.jsonc` runs the build and serves `dist`. Under the Worker's build variables add `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY`, because both are read while building. Without them the site only shows a setup notice.
4. On any other host, run `npm run build` with the same two variables and serve `dist` over HTTPS, with unknown paths falling back to `index.html`. Do not cache `sw.js` or `index.html` for long.

## How it works

- **Local first.** Each write goes to an IndexedDB database that belongs to one account, then to the server. Rows have client-made ids and a version, so a retry cannot store something twice. If two devices changed the same row, Settings asks which version to keep.
- **Values as typed.** Loads and distances are stored with the number and unit you entered, next to a canonical value for comparison.
- **Records and goals** are computed from the log each time, so corrections apply everywhere.
- **Access** is enforced in the database with row-level security on every table, plus foreign keys that include the owner.

## Known limits

- A web app cannot promise an alert on a locked phone. The countdown is still right on return. Reminders appear only while the app is open or in the background, and Settings can export planned sessions to a calendar.
- The atlas has not been reviewed by an anatomist or clinician. A few small muscles, and semispinalis capitis, are absent from the source.
- Muscle roles and starter programs are general guidance, not medical or coaching advice.
