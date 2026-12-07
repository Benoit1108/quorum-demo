# Architecture

A reading-list app in one npm package: an API and a web front, both TypeScript.

| Path                  | What it is                                                                                      |
| --------------------- | ----------------------------------------------------------------------------------------------- |
| `api/src/app.ts`      | the routes (Hono), all under `/api`; `createApp(store)` so tests use a memory store             |
| `api/src/auth.ts`     | demo authentication: `Authorization: Bearer <user id>`, no password                             |
| `api/src/markdown.ts` | a list as Markdown (`toMarkdown`) and its file name (`slugify`), for the owner's export         |
| `api/src/share.ts`    | share tokens and their constant-time lookup for the public route `GET /api/shared/:token`       |
| `api/src/store.ts`    | storage: one JSON file (`data/db.json`, seeded on first start), written whole after each change |
| `api/test/`           | API tests: `app.request()` on a memory store, no server                                         |
| `web/src/Root.tsx`    | the front's routes (react-router, declarative mode), rendered by `main.tsx` in `BrowserRouter`  |
| `web/src/App.tsx`     | the signed-in app: sign-in, lists and the owner's list view; its state stays out of the URL     |
| `web/src/api.ts`      | the front's client of the API                                                                   |
| `web/src/components/` | one component per screen part; each takes the client as a prop                                  |
| `web/test/`           | component tests (Testing Library, jsdom) with `fakeClient()`                                    |

## Front routes

| Path             | What it shows                                                                                  |
| ---------------- | ---------------------------------------------------------------------------------------------- |
| `/shared/:token` | the public page of a shared list (`SharedPage`), read with the anonymous client `client(null)` |
| `/shared/*`      | any other `/shared` path (no token, extra segments): the dead-link message, with no API call   |
| `*`              | everything else: the app (`App`); the selected list is not in the URL                          |

- `useParams` decodes the token, so the client encodes it again as one path segment
  (`encodeURIComponent`): a `/` in the token cannot change the API path. Dot segments (`.`, `..`) are
  removed by browsers and the router before the page sees them. The front does not check the token's
  format: the API answers 404 to any token it does not know.
- The public page alone renders `<meta name="robots" content="noindex">` and
  `<meta name="referrer" content="no-referrer">` (React 19 hoists them into `<head>`), and sets the
  tab title to its h1.
- **Hosting**: the front is a single page. Whatever serves `dist/` must answer `/shared/*` (and any
  other front path) with `index.html`; Vite's dev server and `vite preview` already do.

## Rules

- **Ownership**: a list is visible and editable by its owner only. Another user's list answers
  `404`, exactly like a missing one, so that ids cannot be probed. One exception: a shared list can
  be read by anyone holding its link (`GET /api/shared/:token`, no authentication), which shows its
  name and the title and author of each book only; it stays editable by its owner only.
- **Validation** at the API edge: strings are trimmed, required and bounded (`text()` in `app.ts`).
- The front never trusts its own state for rights: it shows what the API returns.
- Accessibility: every input has a label, errors use `role="alert"`, the selected list uses
  `aria-current`.
- Announcements: a component that reports outcomes ("Link copied.", "Sharing stopped. …") keeps a
  `role="status"` region **always rendered**, empty when there is nothing to say, and only changes its
  text; a region inserted with its text already in it is not reliably announced. It is emptied before
  a repeated message so that the message is read again (see `ShareControls`). An error alert is the
  opposite: it is removed when the action is retried, and each failure inserts a new node (keyed by
  failure), so a second identical failure is announced too. A failure also empties the status region,
  so that an earlier outcome ("Sharing stopped. …") does not sit beside the error.
- Focus: when an action removes the control that had focus, focus goes to what replaced it (Share →
  the link field, Stop sharing → Share, Try again → the new h1 or Try again). A button disabled while
  its request runs (Share, Stop sharing) gets focus back after a failure if disabling it left focus
  nowhere; if the user moved focus meanwhile, it stays where they put it.

## Commands

`npm run dev` (API on 8787, front on 5173 with a proxy), `npm test`, `npm run lint`,
`npm run types`, `npm run format`.
