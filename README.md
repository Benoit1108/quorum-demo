# quorum-demo

A small reading-list app: people keep lists of books they want to read. It is the demo project of
[quorum](https://github.com/Benoit1108/quorum), a team of Claude Code agents that carries a ticket
from refinement to pull request (the quorum repository is private for now).

The app is real but small on purpose: an API, a web front, tests, lint and type checks, and a few
open issues, among them an epic, for quorum to work on in demos and recordings.

## Run it

```sh
npm i
npm run dev
```

Open http://localhost:5173 and sign in as Alice or Bob (demo users, no password).

| Command          | What it does                            |
| ---------------- | --------------------------------------- |
| `npm run dev`    | API on port 8787 and front on port 5173 |
| `npm test`       | API and component tests (Vitest)        |
| `npm run lint`   | ESLint                                  |
| `npm run types`  | TypeScript, no emit                     |
| `npm run format` | Prettier                                |

Data lives in `data/db.json`, created with sample books and lists on the first start; delete it to
start over.

## Layout

See [docs/guides/ARCHITECTURE.md](docs/guides/ARCHITECTURE.md).

## With quorum

`.quorum/config.yaml` is the project's quorum configuration: GitHub for the forge and the tracker,
checks per zone (`api/`, `web/`). From a Claude Code session in this folder with quorum installed:

```
/quorum 3     # one issue
/quorum 1     # the epic "Share a reading list", issue after issue
```

## License

MIT
