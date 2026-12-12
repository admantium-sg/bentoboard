# BentoBoard

A kanban board that lives in your Git repository.

BentoBoard keeps tickets and documents in a connected GitHub repository. The repository is the source of truth.

The live app runs at [bentoboard.admantium.com](https://bentoboard.admantium.com).

![A kanban board that lives in your Git repository](public/app-preview.png)

## Features

- Drag-and-drop kanban boards
- Workspace and file management in a connected GitHub repository
- Multi-select file list
- Views for projects, inbox, research, skills, workspace folders, status and settings
- New projects scaffolded from the overview
- Markdown rendering with frontmatter and hard line breaks
- Commit and push on every change
- Zustand client state

## Connected repository layout

BentoBoard keeps its data in one folder of the connected repository: `bentoboard/`. Everything else in the repository stays yours — the app writes nothing outside of that folder.

The folder holds four workspaces: `projects/`, `research/`, `inbox/` and `skills/`. Each project under `bentoboard/projects/` has one folder per status; dragging a card moves the file and records the phase. `project.md` holds `name`, `type` and `repo`. A ticket is one markdown file whose name is its id and whose body holds Description, Tasks, Acceptance Criteria, Questions & Assumption Check, Metadata, Phase History and Attempts.

```text
bentoboard/projects/bentoboard/
├── project.md
├── backlog/
├── to-do/
├── in-progress/
├── in-review/
├── pull-request/
├── blocked/
├── cancelled/
└── done/
```

A repository that was connected before this layout keeps working: on the next connection BentoBoard moves `projects/`, `research/`, `inbox/`, `skills/` and `.leave-db.jsonl` into `bentoboard/` in a single commit — nothing is copied, nothing is deleted, the history of the files stays intact. A folder named `projects` that does not hold a board (a project folder with a phase folder in it) belongs to the user and is never moved.

```yaml
---
name: bentoboard
type: dev
repo: github.com/admantium-sg/bentoboard
---
```

## Sessions and credentials

Nothing about your account is baked into the app, and the browser stores nothing
but an opaque cookie.

- **The app session** is the `bb_session` cookie. It is `httpOnly`, `secure` in
  production and `sameSite: 'strict'`. JavaScript cannot read it, and clearing
  `localStorage` or `sessionStorage` does not touch it — the session survives such a
  cleanup, which is why a signed-in user can still see the workspace afterwards.
- **The GitHub OAuth token** never reaches the browser. It is kept server-side in
  `BENTOBOARD_STATE_DIR/.bb-auth.json`, encrypted with **AES-256-GCM**.
- **What ends the session:** clearing the cookies of the site, or the **Log out**
  button in the start page and in the sidebar. Both call `POST /api/logout`, which
  deletes the sessions, the encrypted token, the connection record and the checkout.
- **Why a new sign-in can ask for no password:** after the BentoBoard cookie is
  gone, the OAuth round-trip can sign you straight back in, because GitHub still
  has a session of its own. That is GitHub's SSO, not a credential kept by
  BentoBoard.
- **The start page is session-aware.** It asks `GET /api/me` first: a live session
  shows the workspace entry and the account, only a real `401` shows the
  **Sign in with GitHub** button.
- **A new sign-in keeps the connection.** The connection record lives on the disk of
  the server, not in the browser. After the cookies were cleared, the sign-in goes
  straight into the workspace instead of the connect page.
- **The connect status is idle when nothing runs.** The status of a connect job is
  kept in the memory of the server. A restart empties it. `GET
  /api/github/connect/status` then answers `idle` — no job, no error. Only a job
  that really failed answers `failed` with its message.

## Tooling

- **Linting** runs on [ESLint 10](https://eslint.org) with the flat config in `eslint.config.mjs`.
- **Tests** run on [Vitest](https://vitest.dev) with the setup in `vitest.config.mts`.
- **Releases** are planned by the `Release` workflow from the commits since the last tag and cut on `main`.

Setup, configuration and the developer workflow: [DEVELOPMENT.md](DEVELOPMENT.md). Behaviour details: [SPEC.md](SPEC.md).
