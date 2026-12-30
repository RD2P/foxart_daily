# Build Foxart Daily

Create a new project from scratch using **React, TypeScript, and Vite**.

The application is an offline-first daily art prompt PWA. It should work on desktop and mobile browsers and be installable on iOS and Android.

## 1. Technology stack

- React
- TypeScript
- Vite
- Tailwind CSS v4
- Zustand for application state
- Dexie.js for IndexedDB persistence
- date-fns for date utilities
- lucide-react for icons
- vite-plugin-pwa for PWA support

Do not use:
- Expo or React Native
- Next.js
- A backend or external database
- Authentication or user accounts
- Cloud services or APIs
- AI integrations

## 2. Core application features

Build the application around four main sections:

### Today
- Display the daily art prompt.
- Show the prompt title, description, category, and reference images.
- Allow the user to select a session duration: 5, 10, or 15 minutes, or a custom duration.
- Start, pause, resume, and end a drawing session.
- Track actual elapsed time.
- Display the total drawing time for the current day.
- The daily prompt should remain consistent throughout the day.

### Activity
- Display a GitHub-style contribution calendar.
- Each square represents one day.
- Intensity is based on total drawing time that day.
- Use these initial intensity levels:
  - 0 minutes: no activity
  - 1–4 minutes: level 1
  - 5–9 minutes: level 2
  - 10–19 minutes: level 3
  - 20–29 minutes: level 4
  - 30+ minutes: level 5
- Allow navigation between months.
- Show the total drawing time when selecting a day.

### Statistics
- Display weekly statistics:
  - Total drawing time
  - Number of sessions
  - Active days
  - Average session duration
- Display monthly summaries:
  - Total drawing time
  - Number of sessions
  - Active days
  - Longest streak
  - Most frequently used prompt category

### Settings
- Configure the default session duration.
- Enable or disable prompt categories.
- Toggle light and dark themes.
- Export application data as JSON.
- Import previously exported JSON data.
- Reset all application data.

## 3. Prompt system

Prompts should be assembled from reusable local data.

Support categories such as:
- Objects
- Animals
- Colours
- Moods
- Concepts
- Ideas
- Styles
- Environments
- Constraints

A prompt can combine multiple elements.

Example:

**Goose and Shoe**

Draw a goose interacting with a shoe.

Each prompt should support:
- Unique ID
- Title
- Description
- Category
- Reference image paths
- Tags

Store prompt data locally in JSON files.

Use a deterministic daily selection algorithm so the same date always produces the same daily prompt.

For now, create a small sample dataset to demonstrate the system. Do not download or generate images.

## 4. Session tracking

Sessions must persist locally.

Store:
- Session ID
- Prompt ID
- Start timestamp
- End timestamp
- Actual duration
- Date

Important implementation details:
- Calculate elapsed time using timestamps, not just interval counters.
- Pausing must exclude paused time.
- Persist active session state so refreshing or closing the browser does not lose progress.
- Support multiple sessions per day.

## 5. Offline-first PWA

Configure the application as a proper PWA.

Requirements:
- Web app manifest
- Application icons
- Service worker
- Cache application assets
- Cache locally bundled images
- Support offline startup after the initial visit
- Configure appropriate theme and background colours
- Ensure the application can be installed from mobile browsers

All application data must remain on the user's device.

Use IndexedDB through Dexie.js for persistent data.

## 6. Project structure

Use a feature-oriented structure similar to:

```text
src/
├── components/
│   ├── layout/
│   └── common/
├── pages/
│   ├── Today.tsx
│   ├── Activity.tsx
│   ├── Statistics.tsx
│   └── Settings.tsx
├── features/
│   ├── prompts/
│   ├── sessions/
│   ├── activity/
│   └── statistics/
├── database/
├── stores/
├── hooks/
├── types/
├── utils/
├── App.tsx
└── main.tsx

public/
├── images/
└── icons/
```

Adjust the structure where appropriate, but keep responsibilities separated.

## 7. Design direction

Use a minimalist, editorial art-journal aesthetic.

Design characteristics:
- Warm off-white backgrounds
- Dark charcoal typography
- Restrained accent colours
- Generous whitespace
- Clear typography hierarchy
- Prominent reference images
- Minimal borders and shadows
- Simple, intuitive navigation

The interface should feel like a dedicated creative tool, not a generic productivity dashboard.

Prioritize mobile layouts while ensuring the desktop experience works well.

Avoid excessive animations, gradients, decorative elements, and unnecessary UI components.

## 8. Implementation approach

Build the project incrementally.

1. Initialize the Vite project and install dependencies.
2. Configure Tailwind CSS.
3. Create the application layout and navigation.
4. Implement the four main pages using sample data.
5. Implement the prompt system.
6. Implement session tracking and persistence.
7. Implement activity tracking and statistics.
8. Configure PWA functionality.
9. Implement JSON export/import.
10. Test the application in the browser.

Start by creating the project structure and implementing the application shell with functional navigation and placeholder content for all four pages.

Do not attempt to implement everything in one large component. Keep the code modular, typed, and maintainable.

Run the application and verify that it builds successfully before finishing.