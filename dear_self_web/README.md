# Dear Self

A calm, local-first personal workspace: tasks, habits, learning, calendar, goals,
finance, period tracking and notes in one place.

Previously named LifeTracker. Only the visible name changed — existing browser data
is reused as-is (see **Storage** below).

## Run locally

```bash
npm run dev      # http://127.0.0.1:5173
npm run check    # syntax check every JS file
```

No install step is required: the app is plain HTML, CSS and ES modules served by a
small Node static server (`scripts/serve.js`).

## Architecture

- **Frontend:** dependency-free vanilla JavaScript (native ES modules), HTML and a
  single hand-written stylesheet. No framework, no bundler, no build step.
- **Backend:** none. `scripts/serve.js` is a static file server only; it exposes no
  API, no database and no server-side logic.
- **Database:** none. All data lives in the browser.

## Storage

| Data | Where it is stored |
| --- | --- |
| Tasks, habits, courses, events (calendar), goals, transactions (finance), notes, period records, categories, profile and settings | One JSON document in `localStorage` under the key `lifetracker.v2` |
| Notes autosave draft | Same document, `drafts.note` |
| Date-range filter preference | `localStorage` key `lifetracker.ranges.v1` |
| Latest quick-restore snapshot (text only) | `localStorage` key `lifetracker.backup.latest` |
| Archived diary entries | `localStorage` key `lifetracker.diary.archive` |
| Uploaded note images | IndexedDB database `lifetracker.notes.images`, object store `images` |

Note bodies store only a small `data-img="<id>"` reference; the image blob itself is
kept in IndexedDB, which is why images survive a refresh without bloating
`localStorage`.

The `lifetracker.*` key names are intentionally unchanged by the rename so existing
records keep loading. Changing them would orphan current data.

Persistence: every mutation calls `store.js` `save()`, which writes the document to
`localStorage` synchronously, so tasks, habits, notes, checklists, finance, period
records and categories survive a page refresh. Images persist through IndexedDB.
Downloaded backups are named `dear-self-backup-YYYY-MM-DD.json` and include note
images as base64; the in-browser quick snapshot stays text-only to respect the
`localStorage` quota.

## Authentication

Not implemented. The profile in Settings is a local display name only — no accounts,
passwords, sessions or server-side identity. Data is tied to the browser profile and
origin, so it is not shared across devices.
