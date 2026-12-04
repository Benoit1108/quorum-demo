# Architecture

A reading-list app in one npm package: an API and a web front, both TypeScript.

| Path                  | What it is                                                                                      |
| --------------------- | ----------------------------------------------------------------------------------------------- |
| `api/src/app.ts`      | the routes (Hono), all under `/api`; `createApp(store)` so tests use a memory store             |
| `api/src/auth.ts`     | demo authentication: `Authorization: Bearer <user id>`, no password                             |
| `api/src/share.ts`    | share tokens and their constant-time lookup for the public route `GET /api/shared/:token`       |
| `api/src/store.ts`    | storage: one JSON file (`data/db.json`, seeded on first start), written whole after each change |
| `api/test/`           | API tests: `app.request()` on a memory store, no server                                         |
| `web/src/api.ts`      | the front's client of the API                                                                   |
| `web/src/components/` | one component per screen part; each takes the client as a prop                                  |
| `web/test/`           | component tests (Testing Library, jsdom) with `fakeClient()`                                    |

## Rules

- **Ownership**: a list is visible and editable by its owner only. Another user's list answers
  `404`, exactly like a missing one, so that ids cannot be probed. One exception: a shared list can
  be read by anyone holding its link (`GET /api/shared/:token`, no authentication), which shows its
  name and the title and author of each book only; it stays editable by its owner only.
- **Validation** at the API edge: strings are trimmed, required and bounded (`text()` in `app.ts`).
- The front never trusts its own state for rights: it shows what the API returns.
- Accessibility: every input has a label, errors use `role="alert"`, the selected list uses
  `aria-current`.

## Commands

`npm run dev` (API on 8787, front on 5173 with a proxy), `npm test`, `npm run lint`,
`npm run types`, `npm run format`.
