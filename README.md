# Foxart Daily

Foxart Daily is an offline-first drawing prompt PWA for local, distraction-free art practice. It is built with React, TypeScript, and Vite, with a warm editorial interface designed for desktop and mobile browsers.

## Current status

The application shell and bright editorial interface are implemented. The prompt library, deterministic prompt assembly, configurable prompt combinations, category filtering, reference-image preference, local session persistence, Activity calendar, Statistics summaries, PWA configuration, and development reference-image tool are implemented.

Automatic cloud backup, account access, and JSON data import/export are not implemented. Settings includes a local reset for drawing sessions and preferences. Light and dark appearance selection is available.

## Quick start

Requirements:

- Node.js 20 or newer
- npm

```sh
npm install
npm run dev
```

Open `http://localhost:5173` for the application.

Common commands:

- `npm run dev` — start Vite in development mode
- `npm run build` — type-check and create the production build
- `npm run lint` — run ESLint
- `npm run preview` — preview the production build locally

## Technology

- React 19 and TypeScript
- Vite 8
- Tailwind CSS 4
- Zustand for preferences and application state
- Dexie.js for IndexedDB session persistence
- date-fns for dates
- lucide-react for icons
- vite-plugin-pwa for PWA output
- Sharp in the development-only image tool

## Core features

### Today

- Assembles one daily prompt from 1–5 reusable prompt elements
- Shows the combined title, description, categories, and tags
- Supports optional downloaded reference images
- Provides 5-, 10-, and 15-minute session choices
- Supports custom session lengths from 1 to 180 minutes
- Saves active, paused, and completed sessions to IndexedDB
- Restores an in-progress session after a page refresh
- Supports pausing, resuming, finishing early, and automatic completion at the target duration
- Supports reference-image navigation with arrows, pagination dots, and touch swipes
- Prompts without references have an explicit empty state
- Shows guidance and disables session start when no prompt categories are enabled
- Calculates elapsed time from timestamps and shows today's saved total

### Activity

- Provides month navigation and a GitHub-style calendar layout
- Intensity bands are defined for 0, 1–4, 5–9, 10–19, 20–29, and 30+ minutes
- Shows each day's recorded minutes, session count, and intensity

### Statistics

- Displays current-week and current-month totals from saved sessions
- Includes session counts, active days, average session length, monthly longest streak, and most frequent prompt category

### Settings

- Default drawing duration: 5, 10, 15, 20, or 30 minutes
- Light and dark appearance preference
- 1–5 prompt elements per daily prompt
- Prompt category enable/disable controls, including select all and deselect all
- Reference-image visibility
- Full application reset clears local sessions and preferences after confirmation
- JSON export/import are deferred

## Prompt system

Prompt elements are kept in `src/features/prompts/data/prompt-elements.json` and shared by the app and standalone collection CLI. Each element has:

- A stable unique ID
- A display name
- A category
- Reusable tags

Supported categories include fruits, animals, landscapes, colours, emotions, architecture, art styles, people, objects, clothing, food, plants, nature, weather, seasons, time of day, materials, textures, concepts, ideas, patterns, symbols, vehicles, buildings, fantasy, culture, and constraints.

The daily prompt assembler:

1. Filters elements to enabled categories.
2. Uses a deterministic date seed.
3. Avoids repeating categories where possible.
4. Combines the configured number of elements.
5. Generates a stable title and description.
6. Merges downloaded reference image paths.

Example combinations:

- Goose and persimmon
- Red scarf and rugged coast
- Teapot, winding staircase, and wonder

Preference changes can produce a new prompt for the current day, while unchanged preferences remain deterministic.

## Development reference-image tool

The image collection tool is only available in Vite development mode:

- Application: `http://localhost:5173`
- Reference manager: `http://localhost:5173/__foxart/reference-images`

Workflow:

1. Start the app with `npm run dev`.
2. Open the reference manager in a browser.
3. Use **Find missing images** to start automatic collection for prompt elements that have no saved images.
4. Leave the local development server running while it searches Wikimedia Commons and saves up to two eligible images per prompt.
5. Use **Pause** to stop at a safe request boundary. After refreshing the manager or restarting Vite, use **Resume** to continue the saved run.
6. Review saved images in the manager and use **Replace** or the existing manual search and URL workflows for images you want to change.

Automatic collection searches using each prompt element's exact name and saves the first two eligible results that successfully download in Wikimedia's result order. Failed or unsupported candidates are skipped; prompts with no eligible results are reported for manual follow-up. Requests are processed sequentially with a 10-second minimum interval, and longer Wikimedia `Retry-After` instructions are honored. The run can take a while; progress is saved after each search page and image.

The resumable job checkpoint is `tools/reference-images/automation-state.local`, which is ignored by Git and belongs to the local workspace. Refreshing the manager or restarting Vite preserves the job. Deleting the checkpoint loses the job's target/progress state but does not delete images already saved to `public/images/` or their metadata.

Starting a new run only includes prompts with zero images at that moment. Resuming a saved run continues only its original targets, including prompts left with one image. Automation never intentionally replaces existing images. The manager remains available only through the Vite development server; no automation route is included in production.

Saved images use the next available image number automatically. Existing image numbers show a **Replace** action; after choosing it, click a search result to replace that image. Use **Use an image URL instead** for manual preview and download.

The manager requests up to 20 image metadata results per Wikimedia Commons search, filters out originals over 15 MiB before returning any thumbnail URLs, and shows four eligible results at a time. **Load more** first reveals the next four cached results locally; only after those are shown does it request another Commons batch. Repeated query pages are cached in the development server for five minutes. Clicking a thumbnail downloads and processes the original image without a separate preview confirmation.

Downloads are:

- Accepted only as JPEG, PNG, WebP, or AVIF
- Limited to 15 MB
- Resized with a maximum 1200×1200 area
- Rotated according to EXIF orientation
- Converted to deterministic WebP output at quality 82
- Stored in `public/images/` as `{prompt-id}-{01-based-index}.webp`

Metadata is stored in `src/features/prompts/data/reference-images.json`:

- Local public path
- Original source URL
- Attribution text
- Download timestamp

Downloaded images are saved in the project under `public/images/`; they are not stored in a browser database.

The tool validates URLs and blocks non-HTTP(S) protocols, credentials, non-standard ports, localhost/private/link-local addresses, and redirects into private or internal networks.

No downloader code or routes are included in the production application bundle.

## Standalone reference-image CLI

The Python CLI runs directly in a terminal and does not require Vite or the browser manager. It tops every prompt up to two images by default, including prompts that already have one image. Three workers run concurrently, while outbound requests are spaced by one second and Wikimedia `Retry-After` guidance is honored up to a 60-second maximum wait. If Wikimedia requests a longer delay, the CLI defers that prompt and continues with other prompts.

Requirements: Python 3.11 or newer, Pillow, and Rich. From the repository root:

```sh
python3 -m venv .venv
.venv/bin/python -m pip install -e tools/reference-images-cli
.venv/bin/foxart-reference-images --dry-run
```

Run a limited collection before filling the full catalog:

```sh
.venv/bin/foxart-reference-images --limit-prompts 1 --max-images 1
```

Run the default two-images-per-prompt collection:

```sh
.venv/bin/foxart-reference-images
```

Use `--target-count`, `--workers`, `--request-interval`, `--max-retry-wait`, `--prompt-id`, `--limit-prompts`, and `--max-images` to adjust the run. The live terminal display shows each worker's current prompt and action, successful image count, elapsed time, and estimated remaining time. A dry run prints missing counts without making network requests. `--project-root` can point the CLI at another Foxart Daily checkout.

The CLI writes WebP assets to `public/images/` and merges records into `src/features/prompts/data/reference-images.json`, preserving existing images and metadata. Stop the browser reference-image automation before running the CLI; the CLI also locks out another CLI process. Failed prompts are listed at the end and can be retried safely; existing image sources and files are skipped.

## Project structure

```text
src/
├── components/
│   └── layout/
├── features/
│   └── prompts/
│       └── data/
├── pages/
├── database/
├── stores/
├── types/
└── App.tsx

tools/
├── reference-images/
│   ├── app.ts
│   ├── server.ts
│   └── styles.css
└── reference-images-cli/
    ├── pyproject.toml
    └── foxart_reference_images_cli/

public/
├── icons/
└── images/
```

The development tool is intentionally kept outside `src/` so it is not imported by the deployed application.

## Local data

User preferences are persisted with Zustand in browser storage. Drawing sessions are stored in IndexedDB through Dexie and survive page refreshes on that browser and device. Elapsed duration is stored in seconds, and a session's activity is attributed to its local start date. Activity intensity floors partial minutes; an active day requires any positive recorded duration.

Session data is currently device-local. Clearing browser data or changing devices can remove or strand that history. Automatic cloud backup, account sign-in, and JSON data import/export are not yet implemented.

The deployed app is a public static site unless deployment-level access controls are enabled. IndexedDB is persistence, not access control: anyone with the site URL can use the app, and browser-local records should not be treated as confidential. A shared site password can deter casual visitors but cannot separate the two users' records. Separate-device cloud history requires authenticated accounts and server-enforced per-user data access.

Downloaded prompt assets and metadata are repository files. They are not fetched from a backend or cloud service at runtime.

## PWA behavior

Vite PWA configuration generates a web app manifest and service worker. The service worker precaches the app shell and icons for offline startup; reference images are cached on demand with a bounded runtime cache.

The PWA is installable from supporting desktop and mobile browsers.

## Netlify deployment

The repository includes `netlify.toml` with the production build command and publish directory. Connect the GitHub repository to Netlify, use `master` as the production branch, and let Netlify deploy `dist/` after each push. The app is served from the domain root, so local and production asset paths use Vite's default `/` base.

No authentication or cloud database is configured in the current deployment. Do not rely on the public static site or local browser storage to restrict access. To keep casual visitors out, use deployment-level password protection where available; for distinct private histories and automatic backup, add account authentication and database row-level access policies.

The service worker precaches the app shell and icons. Reference images are cached as they are viewed, with a 100-image cap and a 30-day expiration, rather than all being precached during installation.

On iPhone, open the deployed URL in Safari and use **Share → Add to Home Screen**. The app and previously viewed images remain available offline after the first successful load; the image cache is bounded and may be evicted by iOS when device storage is low.

## Design direction

Foxart Daily uses a minimalist, editorial art-journal aesthetic:

- Warm cream backgrounds
- High-contrast charcoal typography
- Yellow, orange, and green accents
- Generous spacing
- Clear prompt hierarchy
- Prominent reference areas
- Minimal borders and shadows
- Mobile-first navigation

## Implementation notes

- Keep prompt IDs and image filenames stable.
- Add reusable prompt elements rather than embedding one-off daily prompts.
- Keep reference source URLs and attribution metadata with downloaded assets.
- Do not add image management UI to production routes.
- Use timestamp-based elapsed-time calculations for drawing sessions.
- Keep application data local to the user's device.

## Production build

```sh
npm run build
npm run preview
```

The production build type-checks the application and generates the deployable PWA output in `dist/`.
