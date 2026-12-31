# Agent Instructions

## Product direction

- Keep Foxart Daily a focused, local-first drawing-practice companion.
- Preserve deterministic daily prompts for a given date and preferences.
- Do not add accounts, cloud sync, or JSON import/export unless requested.
- Keep drawing itself outside the app; prioritize prompts, timing, and practice history.

## Project conventions

- Follow the existing React, TypeScript, Zustand, and Dexie patterns.
- Preferences are browser-local; drawing sessions are stored in IndexedDB.
- Keep reference-image collection and management tools development-only. Do not expose their routes or downloader code in production.
- Preserve the warm editorial visual direction, responsive layouts, and accessible control states.
- Keep the README as the source for setup steps and user-facing feature documentation.

## Validation

- Run `npm test` for behavior changes.
- Run `npm run lint` and `npm run build` before considering a change complete.
- For UI changes, check the affected flow at desktop and mobile widths.