# Vigro

A mobile-first training log with a full-body 3D muscle atlas. React, TypeScript and Vite in front, a Cloudflare Worker with a D1 database behind, Google for sign-in, Three.js loaded only when the atlas is opened. The log works offline and syncs later.

![Today](docs/screenshots/today.png)

More: [active session](docs/screenshots/workout.png), [atlas](docs/screenshots/atlas.png), [settings](docs/screenshots/settings.png).

## Set up

You need Node 22 or later. Nothing else: the database runs inside the local tools.

```sh
npm ci
npm run build && npm start   # http://localhost:4173
```

`npm start` runs the built app, the Worker and a local database kept in `.wrangler`. A small page stands in for Google and accepts any test address, so no Google account is involved. After changing the app run `npm run build` again; Worker changes reload by themselves. To start empty, stop it and delete `.wrangler`. **That deletes your local data.**

| Command                 | What it does                                                                                    |
| ----------------------- | ----------------------------------------------------------------------------------------------- |
| `npm run catalog:build` | Regenerates the shared exercises, muscles and programs from `data/` into `worker/catalog.json`. |

To change the database, add the next numbered file to `migrations/`, list it in `worker/setup.ts`, and update `src/data/rows.ts` and `worker/tables.ts`. A unit test compares the three. Never edit a migration that has been deployed.

## Check

```sh
npm run format:check && npm run lint && npm run typecheck
npm test                  # unit tests
npm run atlas:check       # model files against the muscle list and manifest
npm run build
npm run test:db           # sign-in, access rules and sync against the local Worker
npm run test:e2e          # browser tests on the production build
```

The last two start the local app if it is not running. They only ever talk to this computer, and every test creates its own accounts at `example.com`.
Browser tests use Chromium. On a new machine run `npx playwright install chromium` once.

## Website

Visitors who are not signed in get the public website at `/`. Someone who is signed in finds it at `/about`. Once the app is installed, `/` goes straight to the sign-in page. `/privacy` and `/credits` are open to everybody. The code is in `src/site` and is a download of its own.

Everything on it works: the demonstrations use the app's own person, the set log has a real rest clock, the food search uses the full list, and the plan finder uses the same matching as the app. Nothing typed there is saved or sent. `src/site/site.json` holds the part of the catalog that it needs. Run `npm run site:build` after changing the catalog; a unit test notices when it is out of date. `public/share.jpg` is the picture that chat apps show for a link.

From 1200 px wide the app has a labelled menu at the side and pages with two columns (`src/styles/desk.css`).

## Look

The Vigro brand: dark first, with a light theme in Settings. Shared shapes are in `src/styles/app.css`, and the brand layer in `src/styles/vigro.css` loads after it. `src/styles/glass.css` loads last and holds the translucent floating surfaces and the compact sizes. It turns solid when the device asks for less transparency. Type is Figtree and Anton, both self-hosted. The logo, the cover picture (AI-generated, never an exercise instruction) and the small mark for sizes below 24 px are in `public/vigro`. The exercise pictures in `public/art` are renders of the atlas model. `npm run atlas:art` redraws them and `npm run icons:build` redraws the app icons from `public/icon.svg`.

## Weights in a plan

Someone who enters a recent set of squat, bench press or deadlift gets a starting weight for each exercise in a plan. `src/lib/weights.ts` estimates a one-rep max with Epley's formula, takes a share of it for each exercise and rounds down to what can be loaded. The shares are general gym guidance, not measurements. Anyone without numbers can start from a light guess based on body weight. Once an exercise has been logged, the log decides the next weight until new weights are worked out.

## Demonstrations

Every catalog exercise is shown by a moving man or woman (the user chooses), with written steps, common mistakes and a still picture. `src/coach` holds the code. `moves.ts` describes each movement as hand and foot positions over time, `rig.ts` bends the skeleton to reach them, `contact.ts` keeps the shoes on the floor, `volume.ts` lets muscles bulge as joints bend, `cloth.ts` keeps hips and knees full, and `Stage.tsx` plays it. The code and the model load only when a demonstration or the atlas is opened, and stay available offline after that. The steps come from `data/how-to.txt`.

```sh
npm run coach:text                                # after editing data/how-to.txt
npm run coach:art                                 # redraw the still pictures after changing a movement
COACH_ASSETS=/path/to/assets npm run coach:build  # rebuild both people
npm run coach:check                               # look for floating, sinking and body parts passing through equipment
```

Both people are built from the `assets` folder of the npm package `ara3d-data` 1.4.0 (`npm pack ara3d-data@1.4.0`, then unpack it, no install needed) and from the shipped atlas model. Sources and licenses are in `public/coach/manifest.json` and under Settings, Credits. The movements and texts have not been reviewed by a coach or clinician.

## Body estimate

`src/lib/body.ts` holds the BMI and the US Navy tape formula. The questions for new users and Progress, Measurements both use it. Weight, tape measurements and the estimate are saved as measurements. Height and sex are kept in the profile, because the food target needs them too.

## My 3D body

`/me` turns height, weight and waist into a 3D body (`src/coach/shape.ts` picks the build, `reshape.ts` bends the same person the demonstrations use). Weight comes from the volume of the mesh. It is an estimate for showing, not a measurement, and the goal view keeps the muscle as it is. The body then replaces the man or woman on the Muscles tab and in the demonstrations.

The face scan (`finder.ts`, `scan.ts`, `face.ts`) uses MediaPipe Face Landmarker 0.10.21 in the browser. Keep that exact version: newer ones report usage to Google. Pictures are never sent or stored. The finished face is kept in this device's IndexedDB only and goes on sign-out, on deletion of the account or with "Delete my face". The goal view shows the face as it was scanned, because nobody can know how it will change. The tests use rendered pictures of made-up people (`tests/e2e/faces`), so it has not been checked with a real face or a phone camera in this repository.

```sh
COACH_ASSETS=/path/to/assets npm run coach:me  # rebuild the body types, the face map and the hairstyles
```

## Getting better

- **Limits.** `/limits` shows what someone can squat, bench and deadlift once: the best set of 10 reps or fewer in the last 90 days, or the number they entered while that is higher. The estimate stays apart from the heaviest weight really lifted, and only a lifted weight reaches a goal. The goals are normal goals of the kind `lift_load`. "Test my max" starts a session with three warm-ups and three singles.
- **All-out sets.** The last set of strength, muscle, powerlifting and bodyweight work asks for as many good reps as possible. With a barbell it stops one rep short, because a failed rep can trap someone. It never applies to competition lifts, timed work or easy weeks, and it can be turned off in Settings. Four or more reps over the range doubles the next step in weight.
- **Endurance.** Before a run, ride, hold or round-based exercise the app offers a little more than last time: 10% further at the same pace, 2% faster, five seconds longer or one more round. It starts from a session over a similar distance (`src/lib/progression.ts`, `src/lib/cardio.ts`).

## A workout that fits the day

"Change today's workout" on Today offers eight reasons: less time, equipment taken, training at home, exhausted, a missed workout, another muscle, a long break and pain. `src/lib/adapt.ts` works out the change and says what it did before anything starts. Only that session changes. The plan keeps its exercises and weights.

- Less time cuts sets and then exercises from the end, because the main lifts come first. How long a workout takes is an estimate from sets, reps and rests.
- Replacements work the same muscles with the equipment at hand. They never take over a weight from another exercise.
- An exhausted day halves the sets and takes off about 10%. The next session looks past it when it fills in weights.
- **Pain never leads to a replacement.** The app advises rest and medical help, and can only leave out what works that area.

With Plus on, pain and missed workouts stay free.

**Tools** (`/tools`) holds twelve calculators and timers. DOTS and Wilks use the published coefficients. **My week** on the muscle atlas colours muscles by the working sets of the last seven days: blue from 1, amber from 10, red from 20. It shows what was logged and says nothing about recovery. **The calendar** under Progress counts weeks in a row with a workout, so rest days never break it.

## Food

`/food` keeps a food log per day and meal. `src/lib/food.ts` holds the sums. The target uses Mifflin and St Jeor's formula for the energy used at rest, a usual activity factor and the goal. It never goes below 1,500 calories for men or 1,200 for women, and there is none for people under 18. After two weeks of food and at least four weigh-ins, the app compares the real change in weight with the goal and may suggest 150 calories more or less. Every number is an estimate, and the person can change it.

`/food/week` adds up a week against the daily target, so days over and days under cancel out. A day without food in the log counts neither way, and today only counts once it is over. What it suggests for the days that are left never moves by more than a tenth of the target. `/food/goal` shows how long a goal weight takes. It follows the weight day by day at 7,700 calories a kilogram with the same formula, so the last part takes longer. With four weigh-ins over two weeks the real speed replaces the plan. The goal weight is an ordinary row in `goals`, so it also shows under Progress.

The food list is made from `data/foods.txt`, which names one USDA entry, a picture and the usual portions for each food. The values come from the USDA rows in the npm package `tempo-food-db` 1.0.0 and the pictures from `@lobehub/fluent-emoji-3d` 1.1.0. Portion weights are usual household sizes. To rebuild it, unpack both with `npm pack` into one folder, as `tempo-food-db` and `fluent-emoji-3d`, then:

```sh
FOOD_ASSETS=/path/to/that/folder npm run food:build
```

The long list, `public/food/more.json`, is fetched the first time someone adds food and then works offline. With `data/foods.txt` it holds 12,134 foods:

- Filipino food, cheap meals and dishes from other countries are recipes in `data/dishes.txt`. Their values are the sum of USDA ingredients over the finished weight. Recipes differ, so these are estimates.
- Packaged brands come from [Open Food Facts](https://openfoodfacts.org): everything sold in the Philippines and the foods that people look up most. Entries are left out when their calories do not fit their protein, carbs and fat. The brand rows are a derived database under the ODbL 1.0, so they have to stay available under that license, also when Vigro is paid.
- The rest are the other USDA entries. Meats that share one name with very different values are left out.

`tools/food/off.py` filters the Open Food Facts export and says how to download it. Then run `FOOD_ASSETS=/folder npm run food:more`.

Sources and licenses are in `public/art/food/manifest.json` and under Settings, Credits. People can add foods that are not in the list. A food they share can be found by everyone who is signed in (`worker/foods.ts`). Answers hold its name, portion and numbers, never who added it. Foods with links in the name or numbers that cannot be right are left out, the ones most people use come first, and three reports hide a food from everybody. Unsharing, deleting a food or deleting the account takes it away at once. There is no barcode scanner. It would need a product database from another company.

## Vigro Plus

`PLUS` in `wrangler.jsonc` turns the paid plan on (`"on"`). While it is off, nobody sees it and every feature is open. When it is on, an account is on Free until it starts its one trial of 14 days, without a card. `worker/plus.ts` keeps the end date, so the app cannot extend it. After the trial the account is on Free again and keeps everything it has.

Free holds the workout log, demos, history, records, starter plans, food log, Clips, the surface of the atlas and three own workouts. Plus adds the deep muscles, starting weights and weight steps, muscle workload, workouts changed for the day, food targets and more own workouts. `src/lib/plus.ts` and `src/screens/Plus.tsx` hold the limits and the pages. The limits are checked in the app, because workouts are made offline.

The question about the price on the website (`src/site/Site.tsx`) describes both plans, so change it when Plus is turned off.

Not built yet: taking payments. That needs a payment provider, a privacy policy and terms. While Plus is on, Spotify stays disconnected, because Spotify does not allow its connection in an app that is sold without its approval.

## Community

- The **Clips** tab (`/clips`) is a feed of full-screen posts with photos, short videos or a finished workout. A tap on the reaction button reacts at once; hold and slide to choose one of six. Videos play by themselves, one tap pauses, two quick taps give a heart. Tapping a name shows that person's posts.
- People join with a name of their own. Others see that name, never the account or email. A shared workout holds its name, minutes, sets and exercises, never the weights.
- Before posting, a photo or video can be turned, cropped to the screen and written on; a video can also be cut to any part of up to 90 seconds and made silent (`src/data/edit.ts`, with Mediabunny in the browser). The preview and the finished file are drawn by the same code. People can be tagged, are told about it and can remove the tag.
- Photos are made smaller and lose their hidden details on the phone, videos lose their place and phone name. The Worker cleans every file again (`src/lib/media.ts`) and decides its type from its bytes.
- Files are kept in Workers KV: 24 MB for one file, 900 MB in all, 40 files and 20 posts a day for one person. They are sent only to signed-in members who may see the post.
- A report hides a post from that person at once, and from everybody after three reports. Blocking works in both directions. To let someone remove any post, set `moderator = 1` on their row in `members`.
- Leaving, or deleting the account, deletes the posts and files.

## Messages, vibration and music

- **Messages** use web push. The Worker makes its key pair on first use and keeps it in the database (`app_meta`). Each person has one Durable Object, `Clock`, that wakes at the end of a rest while the app is hidden, and at the reminder time on planned days. Messages are encrypted for the device.
- **Notifications** (`/notifications`, the bell on Today) lists what is open now and what happened in Clips in the last 30 days (`src/data/news.ts`). What was seen is remembered on the device. Settings, Notifications holds every switch and sends a test message.
- An iPhone receives messages only when Vigro is on the Home Screen. The app icon shows a mark while today's training is open.
- **Vibration** uses the browser on Android. iPhones have no such feature for web pages, so a hidden system switch is flipped, which taps on iOS 18 and newer.
- **The Spotify logo** in `public/spotify` is the unchanged file from Spotify's design guidelines. Those require it next to songs from Spotify, and forbid altering it, pairing it with another brand's logo or suggesting a partnership.
- **Music** is chosen, played and paused in the workout once a person connects Spotify (`src/data/spotify.ts`). The sign-in uses PKCE and stays in the local database of that device. Vigro searches and controls through the Web API, and the sound comes from that person's Spotify app. This needs Premium. Vigro does not stream itself, because Spotify forbids that in apps that cost money. Without a connection, a pasted link still works.

To turn the connection on, create an app at <https://developer.spotify.com/dashboard> with the Web API, add `https://<your address>/spotify` as redirect URI, and put its client ID in `SPOTIFY_CLIENT_ID` in `wrangler.jsonc`. It is public. Spotify allows five named people on a personal app, added under User Management, and only for non-commercial use. The ID is empty now, so the button is not shown. It can return with Business access, which needs a registered business and approval from Spotify. Never put this feature behind a payment. The server also holds the ID back while Plus is on (`worker/index.ts`), so change that line too once access is given.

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

The site, server code and database run on Cloudflare. Google Cloud is used for the sign-in button only, and there is no secret to keep.

1. In Google Cloud, set up the **OAuth consent screen** (audience: external) and publish it. Then create an **OAuth client ID** of type _Web application_ with the redirect URI `https://your-address/api/auth/callback`.
2. Put the client ID in `GOOGLE_CLIENT_ID` in `wrangler.jsonc`. It is public. While it is empty, the app says that sign-in is not set up.
3. For your own copy, create a database with `npx wrangler d1 create gymapp` and put its ID in `wrangler.jsonc`. The first deploy creates the KV store for community files and the `Clock` objects by itself.
4. Connect this repository to a Worker with the deploy command `npx wrangler deploy`, or run that yourself. It builds the app first. No build variables are needed.

The Worker creates its tables on first use and loads the catalog again whenever it changed. A new address needs its own redirect URI in Google Cloud.

## How it works

- **Local first.** Each write goes to an IndexedDB database that belongs to one account, then to the server. Rows have client-made ids and a version, so a retry cannot store something twice. If two devices changed the same row, Settings asks which version to keep.
- **Values as typed.** Loads and distances are stored with the number and unit you entered, next to a canonical value for comparison.
- **Records and goals** are computed from the log each time, so corrections apply everywhere.
- **Access** is enforced in the Worker, which limits every statement to the signed-in account, and again in the database by foreign keys that include the owner. Someone else's row cannot be read, changed or used as a parent.
- **Sign-in** uses a token signed by Google and checked by the Worker. The session is a cookie that scripts cannot read, and the database keeps only a hash of it. Deleting an account needs a Google sign-in from the last five minutes.

## Known limits

- Messages were tested with a stand-in message service that decrypts them, not with a real iPhone or Android phone. The same goes for the vibration on an iPhone.
- The privacy policy and the terms (`src/site/Papers.tsx`) were written from what the code does. A lawyer has not read them. The public contact address is `CONTACT` in `src/site/legal.ts`.
- Home Screen widgets need a native app. A web app cannot offer them.
- Videos are not converted, so a rare format may not play on every phone.
- The atlas has not been reviewed by an anatomist or clinician. A few small muscles, and semispinalis capitis, are absent from the source.
- Muscle roles and starter programs are general guidance, not medical or coaching advice.

## Releasing a version

The number in Settings comes from `version` in `package.json`. Raise it with `npm version <number> --no-git-tag-version` before publishing. Installed apps look for a new version when they are opened, returned to, back online, every half hour, and when someone taps **Update app** in Settings. A copy that is stuck on an old version is replaced by opening `/api/update` (`worker/update.ts`) in the same browser. The log on the device stays.
