# BentoBoard — Feature Specification

Describes what the current source code does. Written from the code, not from intent. Companion documents: `README.md` (setup and scripts), `.audit/ledger.md` (audit findings, including the gaps listed at the end of this file).

---

## 1. What the app is

BentoBoard is a kanban board and workspace browser whose data lives as plain files in a GitHub repository. There is one mode: a user signs in with GitHub OAuth, grants `repo read:user`, and BentoBoard clones one chosen repository onto the server. There is no local workspace mode and no Basic authentication.

The workspace root holds four folders, each a workspace:

| Folder | Purpose | View |
|---|---|---|
| `projects/` | one folder per project|, one folder per phase, one `.md` file per ticket | project overview at `/projects`, a click opens the kanban board |
| `research/` | research documents, grouped by project folder | folder navigation at `/research` |
| `inbox/` | quick capture, items waiting for a decision | flat list of files at `/inbox` |
| `skills/` | reusable knowledge for the project | folder navigation at `/skills` |

The four folders are never listed in the menu of the sidebar. They are only visible in the file list at `/file-list`, which shows the whole tree of the repository, and in the file explorer at `/file-explorer`. The menu itself is written down in `src/lib/navigation-spec.ts` and described in section 9.2.

The four folders live in one folder of the repository: `bentoboard/`. The root of the repository belongs to the user — the file list and the file explorer show the whole repository, the folder of the app is one folder in it. The app writes only inside `bentoboard/`, so connecting a repository that already holds content never touches the content of the user.

Everything the user changes becomes a git commit.

The repository is the only source of truth. Every folder list, every file list, every document and every ticket is read from the git objects of `HEAD`, never from the working copy on disk. The clone on the server is only the staging area that git commits and pushes from.

A change that exists only on disk is invisible to every view: it is neither listed nor read. A write refuses to overwrite such a change and answers 409. The change becomes visible when the sync commits it, which happens within `BENTOBOARD_PUSH_INTERVAL_MS`.

### 1.1 The layout in the repository

```
<repository>/
├── bentoboard/              the data of the app
│   ├── projects/<project>/<phase>/<ticket>.md
│   ├── research/<project>/…
│   ├── inbox/…
│   └── skills/<skill>/…
└── …                        the files of the user
```

The layout is held by the constants in `src/lib/board.ts`: `WORKSPACE_DIR` (`bentoboard`), `BOARD_ROOT`, `RESEARCH_ROOT`, `INBOX_ROOT` and `SKILLS_ROOT`. Every path of the app is built from them.

A workspace that was created before this layout — the four folders in the root of the repository — is migrated when the repository is connected again: the folders are moved into `bentoboard/` in one commit, the file of the leave tracker comes along. Nothing is copied and nothing is deleted, the history of the files stays intact. The migration only runs when the repository holds a board that looks like a board (a project folder with a phase folder in it). A folder named `projects` that belongs to the user is never moved.

---

## 2. Startup and request guard

### 2.1 Configuration (`src/lib/git/config.ts`)

Configuration is read from environment variables through `loadConfig()`. A missing required variable throws at startup, so a misconfigured deployment fails at boot rather than per request.

Configuration requires `BENTOBOARD_GITHUB_CLIENT_ID`, `BENTOBOARD_GITHUB_CLIENT_SECRET` and `BENTOBOARD_APP_ORIGIN`. Optional: `BENTOBOARD_STATE_DIR` (default `$BENTOBOARD_ROOT_DIR/.bentoboard`, so `BENTOBOARD_ROOT_DIR` is required when it is unset), `BENTOBOARD_PUSH_INTERVAL_MS` (default 60000 = 1 minute), `BENTOBOARD_GIT_AUTHOR_NAME` and `BENTOBOARD_GIT_AUTHOR_EMAIL`. GitHub REST calls use `https://api.github.com`; git remotes use `https://github.com/<owner>/<repo>.git`.

### 2.2 Startup (`src/instrumentation.ts`)

On boot the app reads the users directory in the state dir. It starts a timer that repeats the sync every `BENTOBOARD_PUSH_INTERVAL_MS`, then runs one sync for every login with a stored connection. A global flag prevents a second loop from starting.

The loop is the safety net, not the way the work leaves the app: it commits the work that happened outside the app, fetches the commits of the other writer and integrates them. The work of the app itself is published with the write that made it (section 2.5). Every cycle is logged: the login, the branch, the ahead count and the result.

### 2.3 Request guard (`src/proxy.ts`)

Runs on every request except static assets. Two rules:

1. *Origin check.* Any method other than GET, HEAD or OPTIONS must come from `BENTOBOARD_APP_ORIGIN`, or carries `sec-fetch-site: cross-site`. This blocks cross-site writes.
2. *Session check.* `/`, `/connect`, `/api/me`, `/api/logout`, `/api/health` and `/api/auth/github*` are public. Every other path needs a `bb_session` cookie, otherwise the browser is redirected to `/`.

`/connect` is public because the session cookie is `strict`: it is not sent on the redirect that follows the sign-in with GitHub. The page itself asks the API, and the API answers with the session. `/api/health` is public because a health check carries no cookie.

### 2.4 Workspace resolution per request (`src/lib/workspace-request.ts`)

Every file and kanban route asks `workspaceForRequest(request)` for the `repoPath` of the connected GitHub repository for the signed-in user. A missing session is 401, a missing connection is 409.

`workspaceGitForRequest(request)` returns the same workspace with the branch, the token and the state directory. The write routes need them to publish their commit. The token stays on the server, it never reaches the browser.

### 2.5 Publishing a write (`src/lib/git/publish.ts`)

A write that changes the repository is committed and **published right away** — there is no push buffer and no push interval for the work of the app:

1. The write route commits the changed paths (`commitPaths`) inside the queue of the workspace.
2. The publish follows in the background (`publishInBackground`), queued behind the write so the git operations of a workspace never overlap. The route answers the user before the push is done.
3. The push itself (`publishBranch`): push, and when the remote moved ahead, fetch, rebase and push once more.
4. The result lands in the status of the login (`src/lib/git/status.ts`): `ok`, `failed` or `reset`. The sidebar shows it as `git: <branch> · <result>`.

**The remote is the source of truth.** When the rebase stops on a conflict, the app does not keep a diverged clone: the clone is dropped and cloned again from the remote (`resetToRemote`, `src/lib/git/reset.ts`). The local commits are dropped with it, the status names the files that conflicted. The work in the working tree is carried over as a patch when a reconnect recreates the clone; after a conflict it is dropped, because it is what caused the conflict.

The connect path uses the same reset, so there is one implementation of "the remote is authoritative".

### 2.6 The credentials of the git operations (`src/lib/git/repo.ts`)

The token of the remote never reaches the disk. The git operations ask for it with an askpass script: `GIT_ASKPASS` points at `<stateDir>/users/<login>/askpass.sh` (mode 700), the script holds no token and prints `$BB_GIT_USERNAME` and `$BB_GIT_TOKEN` from the environment of the git process. The token is therefore not in the remote URL, not in `.git/config`, not in the command line and not in the file.

The script belongs to the login, so the operations of two logins never write over each other. It is written through a temp file and a rename, so a git process never finds it half written and prints an empty password.

The environment is built per operation, so two logins never share it. The environment of the app itself never holds a token.

**The environment of a git process carries what git needs and nothing else**: `PATH`, `HOME`, `LANG`, `GIT_ASKPASS`, `GIT_TERMINAL_PROMPT`, `BB_GIT_USERNAME` and `BB_GIT_TOKEN`. The secrets of the deployment (`BENTOBOARD_GITHUB_CLIENT_SECRET` and the rest) do not reach a git process, and a git process does not pass them to a hook, a filter or a credential helper.

---

## 3. Authentication and connection

### 3.1 GitHub sign-in

`GET /api/auth/github` creates a one-time state token (10 minute lifetime), stores it as the `bb_oauth_state` cookie and redirects to GitHub's authorize endpoint with the `repo read:user` scope. A second tab must not silently overwrite a sign-in that is in flight — the callback of that sign-in belongs to it. The route answers such a request with the HTML of a pending page that offers the restart instead of a dead end: the user starts over, and the old attempt is dropped. `GET /api/auth/github?restart=1` drops the pending state and starts a new sign-in. A state that was abandoned — stale or unknown — is dropped as well, and the sign-in starts again with a fresh cookie.

`GET /api/auth/github/callback` verifies that the returned state matches the cookie and has not been consumed, exchanges the code for a token, fetches the GitHub profile, stores the user and the encrypted token, creates a 7-day session and redirects to `/inbox` when the login has a connected repository, otherwise to `/connect`. A login that already has a connection record does not need the connect page: the workspace is there, the connect page is for a login without one. The lifetime of the token is kept with it, so a session that outlives the token refreshes it instead of failing every push. The id of the sign-in binds the session to it: a later sign-in ends this session. Any failure redirects to `/?auth=error`.

A GitHub user id may not be moved to a different login name; that is rejected.

### 3.2 Repository listing

`GET /api/github/repos` requires a session and a stored GitHub token. It calls GitHub's HTTPS `/user/repos` endpoint with a bearer token, 100 repositories per page, until a page has fewer than 100 entries. Each entry is returned as `{ id, fullName, name, defaultBranch, htmlUrl }`.

### 3.3 Session storage (`src/lib/auth/session-store.ts`)

The state of the app lives in `<stateDir>/.bb-auth.json` (mode `0600`), written through a temp file and a rename so a crash cannot truncate it. It holds the index of the logins, the sessions and the sign-in states — nothing that belongs to a single login alone.

**The credentials of a login live in the directory of that login**: `<stateDir>/users/<login>/auth.json` (mode `0600`) with the key that decrypts the token in `<stateDir>/users/<login>/secret.key` (mode `0600`). The token of a login and the key that decrypts it never leave that directory, so the file of one login tells nothing about another one. The directories on the way are mode `0700`: the state directory, `users/`, `users/<login>/`, the checkout and the delta directory.

- **Sessions and states are hashed** with SHA-256 before being stored; the raw token only ever exists in the cookie.
- **The GitHub token is encrypted** with AES-256-GCM using a 32-byte key of the login. The key is created on first use; if it already exists it is reused.
- **The token lives apart from the connection.** The token of a login is in its own field of the store, the connection holds the details of the repository. A repository can be disconnected without losing the sign-in.
- **The path of the checkout is derived** from the login and the state directory (`repoPathFor()` in `src/lib/git/state.ts`), never read from a file that can be edited. A login with a path segment in it is refused before it becomes a path segment.
- **An older store is migrated on the first boot.** The tokens of the older layout — one file with one shared key for every login — are decrypted with the shared key and written into the store of their own login, each with a key of its own. The shared key is gone afterwards. A token that cannot be decrypted is dropped: the user signs in again.
- **Writes are serialized** through a promise chain inside the store, so two requests cannot interleave read-modify-write cycles.
- The file is re-read and validated on every operation; a malformed file throws `Invalid auth store`. Connection records with an unrecognised shape are dropped, so an older auth file does not block sign-in.

Session lifetime is 7 days; OAuth state lifetime is 10 minutes.

### 3.4 Connecting a project (`/connect`)

`GET /api/github/repos` lists the user's GitHub repositories (paginated 100 at a time).

`GET /api/github/connection` reports the repository of the signed-in user: `{ connected, repository, branch, status }`. `status` is the state of the last publish.

`DELETE /api/github/connection` disconnects the repository: the connection is dropped from the store, the checkout of the login and the copies a reconnect left behind are deleted, and the status is cleared. **The GitHub token stays** — the sign-in survives, another repository can be picked right away. The path of the checkout comes from the login and the state directory, never from a file that can be edited; a stored path that points somewhere else is only removed when it is inside the state directory.

`POST /api/github/connect` takes a repository id, re-checks it against that list, and starts the connect job in the background, returning 202.

`GET /api/github/connect/status` reports the job's stage: `cloning`, `listing`, `preparing`, `publishing`, `done` or `failed` (with the error message). A `done` job can carry a warning, for example local work that did not merge into the new clone.

The `/connect` page places the chosen repository on the left and a status panel on the right. The selected row stays highlighted. A failed job shows the error returned by the status endpoint next to the stage, with a Retry button in the same panel.

The connect job (`src/lib/git/connect.ts`):

1. **cloning** — clones `https://github.com/<owner>/<repo>.git` into `<stateDir>/users/<login>/repo`, shallow and single-branch. The token is supplied through an askpass script, never in the remote URL. If the directory already exists and points at the same remote, the clone is compared with the remote branch: the remote is authoritative, so a clone that misses commits of the remote branch is stale and is thrown away, the work of the old clone is kept as a patch and put back into the new one. If the directory points elsewhere it is renamed to `<repo>.previous-<uuid>`; the copy is removed after a successful connect.
2. **listing** — reads the tree at HEAD to find the workspace folders and any project folders under `bentoboard/projects/`.
3. **preparing** — a repository that already has a board is left alone, the app writes nothing into it. A workspace of the old layout is moved into `bentoboard/` in one commit (section 1.1). A repository with content but without a board gets the board `default` with the eight phase folders under `bentoboard/projects/`, an empty repository gets the four workspace folders as well.
4. **publishing** — pushes the branch to GitHub. A push that is rejected because the remote moved ahead is rebased onto the remote branch and pushed once more.
5. **done** — stores the connection (repository id, path, branch, repo path, encrypted token).

If the remote has no branches at all, the app initialises an empty git repository in the target folder and adds the remote instead.

A repository without a board gets the project `default` with all eight phase folders. A repository that already has a board keeps its projects and their phase folders as they are.

The `/connect` page polls the status every 500 ms while a job runs and offers a retry button on failure. It shows an "Authorize GitHub" button when no token is stored yet and a "Sign in again" link when the session is gone.

---

## 4. Filesystem API

All paths are relative to the workspace root and are checked before use. Lists and reads come from the repository (`HEAD`); writes land in the working copy and are committed right after.

### 4.1 Path guard (`src/lib/path-guard.ts`)

- A path may not be absolute, contain a NUL byte, or contain a `..` segment.
- A single path segment (project names, phase names) must match `^[A-Za-z0-9._-]+$` and may not be `.` or `..`.
- After resolution the path must still be inside the root.
- For existing paths the real path (after following symlinks) must also be inside the root, which catches a symlink pointing out of the workspace.
- The workspace root itself can never be deleted.

A rejected path gives 400, or 403 for a symlink escape.

### 4.2 Endpoints

The routes are named after the view they serve: `file-explorer` is the File Explorer, `file-list` is the File List, the Inbox, the Skills and the Research view. The file operations (`read`, `write`, `file`, `mkdir`, `delete`) are shared by the views, and `images` and `raw` belong to the document editor.

| Method | Route | Behaviour |
|---|---|---|
| GET | `/api/fs/file-explorer?path=` | Lists one directory — the data of the File Explorer. Hidden entries (dot-files, `.git`, `node_modules`) and symlinks are skipped. Directories come before files, each group sorted by name. A `.json` file returns its own metadata. |
| GET | `/api/fs/file-list?path=` | Returns the tree below a path: every folder and file, nested — the data of the File List, the Inbox, the Skills and the Research view. The tree starts at the repository root and holds every folder of the repository; no folder is treated specially. Hidden entries are skipped. |
| GET | `/api/fs/read?path=` | Returns a file's content, its SHA-256 hash, size and modification time. Files over 5 MB are refused. |
| POST | `/api/fs/write` | Writes `{path, content, expectedHash}`. Writes to a temp file and renames it over the target. If the current file's hash differs from `expectedHash`, the write is refused with 409 and the current hash is returned. |
| POST | `/api/fs/file` | Creates `{path, content?}`. Refuses to overwrite: an existing file gives 409. Content over 5 MB is refused. |
| POST | `/api/fs/mkdir` | Creates a directory. An existing path gives 409. |
| DELETE | `/api/fs/delete` | Deletes a file or a directory and everything under it. The workspace root cannot be deleted. |
Writes to the same workspace go through one queue, so two requests never fight over its git index. Each write is also committed with a message naming the path, and published right away (section 2.5).

---

## 5. Documents API

| Method | Route | Behaviour |
|---|---|---|
| GET | `/api/docs/list` | Lists the `.md` and `.txt` documents of the workspace with their title, category (the workspace folder they live in), project (parent folder) and the time of the repository's last commit. `?category=name` filters by that folder. |
| GET | `/api/docs/[...path]` | Returns a document's content, SHA-256 hash, title (first `# ` heading, else the file name) and the time of the repository's last commit. |
| POST | `/api/docs/[...path]` | Writes a document. `expectedHash` is optional: for a new file it may be omitted, for an existing file it is required and a mismatch gives 409. |

The documents of the app live in the four folders of the workspace: `bentoboard/projects`, `bentoboard/research`, `bentoboard/inbox` and `bentoboard/skills`. Only those folders are walked, listed and edited: a path outside of them is refused with 403. The files of the user stay untouched, and the size of the document list follows the size of the workspace, not the size of the repository.

Documents are read from the repository, not from the working copy on disk, so a document that only exists in a commit is opened like any other.

---

## 6. Kanban API

### 6.1 Phases

The eight phases, in board order: `backlog`, `to-do`, `in-progress`, `in-review`, `pull-request`, `blocked`, `cancelled`, `done`.

### 6.2 Ticket file format

A ticket is a markdown file at `projects/<project>/<phase>/<ACRONYM>-<NNN>-<slug>.md`. The file name gives the ticket id (`DASH-019`), the acronym and the number. An optional symbol (`⏳`, `⏸`, `❌`) may sit between the number and the slug. A file whose name does not follow this pattern is not a ticket and never reaches the board.

The title of a ticket is the first `# ` heading of the file and the only one: `# BENTO-159 One State Transition Writes the Phase History Row`.

The app reads the tickets of the board, shows them and moves them between the lanes. It can create a ticket from a title — a skeleton with the number, the title and the empty sections. The work of a ticket, its description, its tasks and its acceptance criteria, is written by the workflow of the board and not by the app. This section names the format that the app reads and the skeleton that the app writes.

The board reads the tickets of a lane and the files of a project in one git process each: the content of every file is asked for at once and not file by file.

**The metadata of a ticket lives in its frontmatter.** Every key of the block is read into the metadata record of the ticket — the rank (`order`), the priority, the type and the keys a project adds (`source`, `related`, `applies-to`, …). The keys are lower case, the multi word keys are joined with a dash.

```
---
order: 159
priority: high
type: feature
source: "the request of the operator on 2026-12-24 — \"the phase row of a hand move\""
related: "`src/lib/kanban/phase-transition.ts`, BENTO-138"
---
```

The frontmatter carries `order`, `priority` and `type` first, in that order, then the other keys (`source`, `related`, the project specific ones). `order` is the ticket number, `type` is one of `feature`, `bug`, `refactor`, `security`, `maintenance` and `docs`, `priority` is one of `blocker`, `high`, `medium` and `low`. A value that is not a plain word is quoted and never spans two lines.

The `## Metadata` section is not part of a ticket. The frontmatter is the only source of the metadata: every key of the block is read into the metadata record of the ticket, and a key that stands outside the block — in a `## Metadata` section of a file that was never migrated — is not read at all. A ticket of the board carries a frontmatter and nothing else.

The parser reads these sections:

| Heading | Becomes |
|---|---|
| `## Description` | description text |
| `## Tasks` | task list with checked state |
| `## Acceptance Criteria` | acceptance criteria with their checked state |
| `## Questions & Assumption Check` | ticked items become assumptions, unticked become questions |
| `## Phase History` | table rows of phase, date, notes |
| `## Attempts` | table rows of number, phase, question, attempts, resolution |

A heading that is not in the table is not a section of the ticket: its lines are not read. The obsolete `## Tasks from code review` of the old format is such a heading — the findings of a ticket live in its `## Tasks` section as bug tasks, and a finding that stands in both places is counted once in the task bar of the card.

**What the app writes when the operator creates a ticket.** The skeleton carries the number, the title and the empty sections; the board workflow fills the rest of the file:

```
---
order: 159
priority: medium
type: feature
---

# BENTO-159 One State Transition Writes the Phase History Row

## Description

## Tasks
- [ ]

## Acceptance Criteria
- [ ]
```

The number is the next free one of the project and the title is the kebab case of the heading. The `## Phase History` section is not part of the skeleton: the phase route creates it when it appends the first row.

**The priority is one of four values.** `blocker`, `high`, `medium` and `low`. The value of the key is read as it stands and shown on the card as a pill of the house style; every one of the four values renders, `medium` included. A `blocker` is the pill of the danger color, a `high` the pill of the warning color, a `medium` and a `low` the quiet chip of the card — a `low` ticket never looks like a `high` one. The stats count the four values; a ticket that carries another value is shown on the card but is not counted in the stats.

**The date of a row of the phase history is `YYYY-MM-DD HH:MM:SS`.** A space separates the date from the time, the seconds are always part of it and the time is UTC — `2026-12-13 09:03:35` is `2026-12-13T09:03:35Z`, never a local time. The ISO form (`2026-12-13T09:03:35Z`), a date without the seconds and a local time are not the form of the board. The app writes the wanted form when it moves a ticket (see the phase route).

**A bug task is a task of the `## Tasks` section that starts with a category.** The line is `- [ ] ` followed by the category and a colon — the file or the endpoint, the behavior, the impact and the fix. The categories are `Bug`, `Risk`, `Security`, `Scale`, `Speed`, `Lean`, `Missing test` and `ci error`. `- [ ]` is an open bug task, `- [x]` a done one. The parser reads the checkboxes of the section only: a plain list item is not a bug task and is not counted as one. A bug task is always appended and never replaces a task that is there.

**A ticket carries up to seven tasks.** Seven is a guideline, not a cap: a ticket that needs more describes more than one change and is split. The app reads every task of the section and shows the first five of them on the card.


The serializer changes in-memory tickets. Route handlers write the markdown files.

#### The order of a lane

The vertical order of the cards of a lane is the `order` key of the frontmatter of the ticket: `order: <number>`. A larger number sits higher in the lane.

| The card | The key it is sorted by |
|---|---|
| has an `order` in its frontmatter | that number |
| has no `order` | its ticket number (`DASH-019` → 19) |

Both keys are numbers in the same space: the ticket number is a project-wide creation sequence, so the tickets that exist today keep their order without a migration and the board looks the same as before. A rank that is not a number is ignored (the ticket number is used), and two cards with the same key are tie-broken by the ticket number and then by the id — a broken or duplicate rank never breaks the board.

The two terminal lanes (`done`, `cancelled`) ignore the rank. They are ordered by the date the card entered the lane: the newest row of the current phase in the `## Phase History` table, read as UTC — the date of a row is `YYYY-MM-DD HH:MM:SS` (see the ticket file format). A card without such a row has no entry date: it goes to the end of the lane, and the ticket number decides among those cards. The commit time of the file is not a fallback — it is the date of the last change of the card, and a change of the card does not move it in the lane.

The rank is written into the frontmatter of the ticket: the key is created when it is missing (it goes to the top of the block), an existing `order` key is overwritten (never duplicated) and the other keys of the block stay as they are. A ticket without a frontmatter — a repository that was never migrated — gets one: the block is created in front of the title. The rank has one source, the frontmatter; the `Order` line of a legacy `## Metadata` section goes away with the write. The rank of a card is visible on the ticket page, which renders the markdown of the file.

The rule lives in one module, `src/lib/kanban-order.ts`. It holds pure functions without node imports, so the server route and the browser use the same rule.

### 6.3 Endpoints

| Method | Route | Behaviour |
|---|---|---|
| GET | `/api/kanban/projects` | Lists the folders under `projects/` (excluding `sessions`) with a generated name, acronym and colour, the ticket count per phase and the total. The list comes in the order of the overview — see *The order of the projects*. |
| GET | `/api/kanban/tickets?project=&phase=` | Lists the tickets of one project, optionally one phase, newest first, each with its content hash. |
| POST | `/api/kanban/tickets` | Creates a ticket with `{project, title, phase}`. Picks the acronym from existing files (or from the project name), takes the next free number, and writes a template file. Refuses to overwrite. |
| GET | `/api/kanban/ticket/[project]/[id]` | Returns one ticket with its hash. |
| GET | `/api/kanban/ticket/[project]/[id]/content` | Returns a ticket's raw markdown, its hash and its path in the repository, for the editor. |
| POST | `/api/kanban/ticket/[project]/[id]/content` | Writes a ticket's markdown after a hash check; a mismatch gives 409. |
| POST | `/api/kanban/ticket/[project]/[id]/phase` | Moves a ticket to another phase: appends a row to its Phase History table, writes the rank of the target lane into the ticket and moves the file to the new phase folder. Refuses if a file with that name already exists in the target phase (409). |
| POST | `/api/kanban/ticket/[project]/[id]/order` | Writes the rank of a ticket into its lane. The body carries the index the card takes in the lane, counted from the top. The route writes the rank between the two neighbours and commits the file of the card — one file, one commit. Refuses the two terminal lanes (400), they are ordered by their date. |
| POST | `/api/kanban/project/[slug]/order` | Writes the order of a project into the frontmatter of its `project.md`. The body carries the index the project takes in the list, counted from the top. The route reads the projects from the repository, writes the order between the two neighbours and commits the file of the project — one file, one commit. |
| GET | `/api/kanban/stats?project=` | Returns totals, counts per phase, task completion, priority counts and the average task completion percentage. |
| GET | `/api/kanban/horizons` | Lists the horizons of the workspace with their members — the tickets of every board that carry the `horizon` key. |
| POST | `/api/kanban/horizons` | Creates, renames, removes or reorders a horizon. The rename writes the new name into the registry and into the `horizon` key of every member ticket, the removal takes the key out of its members — the tickets stay. |

#### The order of the projects

The order of the projects on the overview lives in the frontmatter of `projects/<slug>/project.md` as `order: <number>`. The direction is the one of the lanes: the larger number sits higher, the higher is the earlier in the reading order of the grid (left to right, top to bottom).

| The project | The key it is sorted by |
|---|---|
| has an `order` in its frontmatter that is a number | that number |
| has no `order` (or a broken one) | a derived key: `-(its place among the projects without an order)` — the alphabetically first such project gets `-1`, the next `-2` |

The projects that carry an order come first, the projects without one keep their alphabetical place behind them. A broken order never breaks the overview, and two projects with the same order are tie-broken by their slug.

- **A drag** gives the moved project the number between its two neighbours (the numbers are floats, so `19.5` fits between 19 and 20). One file, one commit — the `project.md` of the moved project.
- **A new project** gets the smallest key of the list minus one: it lands at the end of the list, in the write that creates its `project.md`.
- **The order is kept** when the metadata of a project is written: `projectFileContent` writes only `name`, `type` and `repo`, every other key of the frontmatter stays as it is — the `order` key survives every write, also the edit in the document editor.
- **The number thins out**: when the gap between two neighbours falls below a thousandth, the orders of the list are rewritten as clean numbers in one commit.

The rule lives in one module, `src/lib/project-order.ts`. It holds pure functions without node imports, so the server route and the browser use the same rule.

### 6.4 The board

- Eight columns, one per phase, each with a colour and a ticket count.
- The board of a project carries a selector of the horizon above the lanes: it shows the cards whose ticket carries the chosen horizon, the option `All tickets` shows every card. The sentinel of the selector is the value of `ALL_HORIZONS`, the constant of `src/components/kanban/HorizonSelector.tsx`; a horizon of the workspace that carries the name of the sentinel is not listed a second time.
- Tickets are dragged between columns with `@dnd-kit`. On drop the app calls the phase endpoint and only then updates the local state; if the call fails, the card goes back to where it was and an error popup appears.
- Every card is a drop target of its own. A card that is dropped on another card of the same lane takes its place: the app calls the order endpoint with the index the card takes in the lane, the route writes the rank between the two neighbours and commits the file of the card — one file, one commit. A card that is dropped on a card of another lane is a phase move.
- The cards of a lane are sorted by their rank, the two terminal lanes by the date the card entered them (section 6.2). The list of the API comes in the order of the lanes and the board sorts every lane again, so the order of a lane does not depend on the commit time of a card: editing a card does not move it.
- When the gap between two neighbours falls below a thousandth, the route rewrites the ranks of the lane as clean numbers in the same commit.
- A phase move writes the rank of the target lane into the card as well, in the same write as the phase history: the card lands on top of its new lane. A card that comes back from `done` gets a fresh rank this way. A new ticket gets the rank of the top of its lane in the write that creates the file.
- **Every row of the phase history carries a note.** The note of the request when the move brings one, otherwise a note that names the phase the ticket came from (`moved from in-review to to-do`). A row without a note hides the reason of a return. A `|` and a line break in the note are escaped, so the note never breaks the table. The parser splits a row on the pipes that are not escaped and reads an escaped pipe back as a `|`, so the note of the card is the note the operator wrote.
- The blocked column is outlined in red; cancelled tickets are struck through and dimmed.
- The board of a project takes the whole width of the window; every other page keeps the narrow, centred width of the app. The ticket page of a project (`/projects/<slug>/ticket/<id>`) is an ordinary page and keeps the narrow width.
- A lane has a width of its own: it is 330 pixels wide and never narrower than 290 pixels, so a card of the board is as wide as it was before. The lane does not grow with the window, the rest of the window stays empty instead of stretching a lane. Four of the eight lanes fit next to each other on a window of 1920 pixels with the sidebar open — 330 pixels per lane and a gap of 16 pixels; the lanes that do not fit are folded by the user.
- **A lane folds into a slim bar of about 40 pixels.** The bar wears the colour of the phase, carries the name of the phase written along it in the text colour of the theme and the number of the cards of the lane; the cards of the lane are not on the screen. The fold is a state of every lane on its own: the header of an open lane is the button of the fold, a click on it folds the lane, a click on the bar unfolds it. The name of the phase is a heading of level two inside the button of the fold, the button names the number of the cards of the lane, and the count of the cards of an open lane wears the colour of the phase. A folded lane is not a drop target, a card cannot be dropped into it: a card that is dropped on the bar is refused, the board names the lane that is folded. With all the lanes folded, the eight bars fit into a window of 1920 pixels without a scroll.
- The lanes sit in a horizontal scroller. A row above the board holds the number of the lanes (`8 lanes`) and two arrows; a click on an arrow scrolls the board by about one lane, so the next lane comes fully into view. An arrow that cannot scroll in its direction is dimmed and disabled. The arrows follow the content of the board: they are read again when a lane folds, a board that fits into the window after a fold has a dimmed and disabled right arrow.
- The edge where the board continues carries a soft fade. The scroller of the board keeps its position when the tickets are refreshed, so the lane the user was looking at stays in view. The position that is asked for is the one that is kept — the smooth scroll of the browser arrives later, and the position of the element is still the old one until then.
- The number of lanes that fit into the window is computed from the width of the window, the width of the sidebar and the width of a lane (`lanesThatFit` in `src/lib/kanban-board.ts`). A lane is as wide as the style of the lane says: a width of 330 pixels with a minimum of 290 and a maximum of 330 pixels — a fixed width that the window does not share. The width of a folded lane is a constant of the same module: 40 pixels.
- Each card shows the id, optional symbol, title, description, a task progress bar with the first five tasks, an acceptance criteria bar with the first three criteria, the first three questions, the three newest phase history entries, the priority pill and the modification date.
- **The priority of a card is a pill of the house style.** It is round like the id, the phase and the task count of the ticket page, it names the priority in letters (`BLOCKER`, `HIGH`, `MEDIUM`, `LOW`) and every one of the four values renders, `medium` included. The pill of a `blocker` wears the danger color, the pill of a `high` the warning color, the pills of a `medium` and a `low` the quiet chip of the card — a reader of the board tells three of the four priorities apart.
- **The marker of a task on the full card is a control, not a picture.** It carries the state of the task, has an accessible name, works with the mouse and with the keyboard, and a click flips the marker of that one task line in the file of the ticket: the app reads the file through the content endpoint, flips the line with `toggleTaskLine` (`src/lib/task-list.ts`) and writes it back with the hash of the read. Every other byte of the file stays as it is, and the write goes through the normal ticket path, so it shows up as a commit. The click does not open the ticket and does not start a drag. A file that changed in the meantime is not overwritten: the answer with the status 409 shows the conflict. The acceptance criteria of the card stay pictures.
- The line of a task comes from the parser: `TicketTask` carries the line of the task in the file of the ticket. The line of the model can be stale — the file may have changed since the board was read — so the toggle looks the task up again in the content it reads (section 6.2).
- **New Ticket** creates a ticket in `backlog` and refreshes the board.

### 6.5 Ticket detail page

Shows the id, phase, symbol, task count, the rendered markdown, and the full phase history table. **Edit** switches to a plain textarea; **Save** posts the content with the hash that was loaded, and a 409 shows "File has been modified since you started editing". Retrying uses the hash returned with the 409.

The boxes of the rendered markdown are controls: a click flips the marker of that line in the file of the ticket and writes it through the content endpoint, the same way the board does.

### 6.6 The horizons of the workspace

A horizon is a first-level entity of the workspace, next to the boards: it has a name, it holds tickets of every board, it can be empty, and it is renamed and removed like any other object.

- **The registry of the horizons** is one file of the workspace, `bentoboard/horizons.md`. Its frontmatter carries the list of the names (`horizons`), the position of a name in the list is the order of the horizon. A workspace that is created today starts with `week`, `month` and `future`, in that order.
- **The membership of a horizon** is the `horizon` key of the frontmatter of the ticket — the file is the truth, git is the history, every other tool reads it. The registry holds the names and their order only.
- The list of the horizons sits in the Projects section below the cards of the projects: a full-width row per horizon with its name, its tickets in the lanes of the board and the buttons that create, rename, remove and move it. A **drag** moves a horizon to another place of the order, the same way the cards of a lane move.
- A rename writes the new name into the registry and into the `horizon` key of every member ticket, one commit. The removal writes the key out of its members — the tickets stay on their board.
- **A write reads the file of the member at the moment of the write**, so a file that changed in the meantime keeps the change of the user.
- The horizons are for the human user: the automatic flow ignores them and keeps its absolute order (the kind, the priority, the number).

---

## 7. Leave tracker

A small tracker for "have I dealt with this file yet". State lives in `bentoboard/.leave-db.jsonl` in the folder of the app, one JSON object per line, written through a temp file and a rename. A workspace of the old layout keeps its database in the root of the repository until it is migrated. The database belongs to the app and never to the user's repository: every path that differs from `HEAD` is filtered by it, so the sync loop and a reset that carries the local work over leave it out of the commit.

Each entry has a path, a status (`open`, `done`, `modified`), the file's MD5, and the timestamps and MD5 recorded when it was marked done.

| Method | Route | Behaviour |
|---|---|---|
| POST | `/api/leave-tracker/scan` | Walks the repository, hashes every tracked file (`.md`, `.txt`, `.pdf`, `.json`, `.yaml`, `.yml`) and returns the current state of each. The content of every tracked file is read in one git process, not one per file. A file marked done whose content changed comes back as `modified`. The scan reads the repository (`HEAD`), so it sees a change only after the sync has committed it. The scan database itself stays local and is never committed. |
| GET | `/api/leave-tracker/entries?path=` | Returns the entry for one path. |
| POST | `/api/leave-tracker/entries` | `{action: 'done' \| 'open' \| 'keep-done', path}` changes the status and records the new hash. |

In the file browser each file shows a status icon: an empty circle (open), a tick (done) or a circular arrow (modified). Opening a folder with a modified file shows a dialog offering **Reopen** or **Keep Done**. The document editor has a **Mark Done** button.

---

## 8. Status page

`GET /api/status` reads the JSON files in `status/` from the repository (`HEAD`) and normalises them: it accepts both camelCase and snake_case field names, falls back to the file name for the agent name and to `unknown` for the state, and sorts by the `updatedAt` field in each file, newest first. A file without that field uses the current time.

Because the files come from the repository, a status file that another tool wrote on disk appears on the status page only after the sync has committed it, at the latest after `BENTOBOARD_PUSH_INTERVAL_MS` (default 1 minute).

The `/status` page shows one card per agent with a coloured dot, the agent name, its current task, a progress bar, its blockers and the last update time. States are labelled: Active, Transitioning, Blocked, Error, Idle, Completed.

---

## 9. User interface

### 9.1 Layout

- A fixed desktop sidebar on the left, a bottom tab bar on mobile with Inbox, Projects, Skills, Research, File List and File Explorer. The tab bar opens the same entries as the sidebar.
- The sidebar can be collapsed to icons; the main area's padding follows the sidebar width.
- The sidebar shows the name of the app, the main menu, the file list and the file explorer in their own bar, Settings, a collapse toggle, a theme cycle button and the git sync status line (`git: <branch> · <result>`).

### 9.2 Navigation spec

The menu of the sidebar is fixed. It is written down in `src/lib/navigation-spec.ts`, which is the single source of truth: the sidebar and the mobile tab bar are built from it.

| Bar | Entry | Route | View |
|---|---|---|---|
| Menu | `Inbox` | `/inbox` | flat list of files |
| Menu | `Projects` | `/projects` | project overview, a click opens the kanban board |
| Menu | `Skills` | `/skills` | folder navigation over `skills/` |
| Menu | `Research` | `/research` | folder navigation over `research/` |
| Divider | | | |
| Own bar | `File List` | `/file-list` | folder navigation over the repository root |
| Own bar | `File Explorer` | `/file-explorer` | the file explorer: one folder at a time |
| Bottom | `Settings` | `/settings` | the settings of the app |

The rules the gate holds:

1. The menu is exactly `Inbox`, `Projects`, `Skills`, `Research`, in that order. The file list and the file explorer sit below a divider in their own bar, the file list first. `Settings` is the last entry, at the bottom of the sidebar.
2. The menu never lists a folder of the repository root. `projects/`, `research/`, `inbox/` and `skills/` are only visible in the file list and the file explorer. There is no boards section and no list of boards.
3. `Inbox` is flat: it lists the files of `inbox/` and nothing else. A file in a subfolder of `inbox/` shows up in the list, the folder itself does not.
4. `Skills`, `Research` and the file list navigate folders. A folder opens on a click, a Markdown or text file opens in the document editor.
5. `Projects` shows the overview of the projects. A click on a project opens its kanban board at `/projects/<project>`.

### 9.3 Pages

| Route | What it does |
|---|---|
| `/` | Landing page with "Sign in with GitHub". |
| `/inbox` | Flat list of the files of the `inbox/` folder, no folders; **New File** creates `inbox/<slug>.md`. Every row shows the size and the last modification time. |
| `/docs/[...path]` | Document editor: rendered markdown, an edit mode, Save and Cancel, a **Mark Done** button, a **Delete** button that removes the open file after a warning dialog, and a back link labelled with the top-level folder. The keyboard shortcuts `e` (open the editor), `Alt+Enter` (save the document) and `Escape` (close the editor) work in this view; both buttons show their shortcut next to the label. The `e` shortcut opens the editor without a modifier, because the browser claims `Alt+e` for its own menu; it does nothing while the editor is open, while a text field has the focus, or while a dialog of the view is open. `Escape` closes the editor and shows the saved document again, it asks before it throws unsaved text away when the document changed, it works with the cursor in the textarea, and it does nothing while no editor is open, while a dialog of the view is open or while a save runs. |
| `/skills` | Folder navigation over the `skills/` folder; **New Skill** creates a markdown file. |
| `/research` | Folder navigation over the `research/` folder, with a search box; **New Folder** and **New File** create items under `research/`. |
| `/projects` | One card per project with colour, name, ticket counts per phase and total. The summary line of the card holds the total of the board — the cancelled tickets included — and the counts of the open phases: in progress, in review, pull request and blocked. All five values are always on the line, each of them with its count, also when the count is zero. The line takes two lines: the row wraps and a count keeps its whole text instead of truncating. The counts carry the colour of their phase — in progress neutral (`--text-muted`), in review blue (`--info`), pull request orange (`--warning`), blocked red (`--danger`) — the colour of a phase marks a count above zero: a count of zero is grey (`--text-muted`), the grey of the count of in progress. The pills in the footer hold the remaining phases — backlog, to-do, cancelled and done, in that order, the zero counts included — so a phase is never printed twice. The cards come in the order of the overview and can be dragged: the handle on the card starts the drag, the card is dropped on another card and takes its place in the reading order of the grid — before the card it was dropped on when the pointer is in the left half of it or above its centre, after it otherwise. The app calls the order endpoint and reads the list again, so the order survives a reload. |
| `/projects/[project]` | The kanban board for one project. |
| `/projects/[project]/ticket/[id]` | Ticket detail and editor. The keyboard shortcuts `e` (open the editor), `Alt+Enter` (save the ticket) and `Escape` (close the editor) work in this view; the **Edit** and **Save** buttons show their shortcut next to the label. `Escape` closes the editor and asks before it throws unsaved text away when the ticket changed, the save goes through the route of the content of a ticket and writes only a ticket whose text changed, and the keys do nothing while a text field or a select of the view has the focus — the editor of the ticket excepted, where `Escape` closes the editor as well — or while a save runs. |
| `/file-explorer` | The file explorer: the workspace root with folders and files as cards. A folder entry opens its own view when it has one. |
| `/file-explorer/[...path]` | One folder: breadcrumb, folders and files, multi-select with checkboxes, delete, new folder, new file. Every folder is treated the same. |
| `/file-list` | File list: the whole tree of the connected repository, starting at its root, with a name filter. Folders open on a click, files open in the document editor. Every row lights up on hover and carries a trash icon that deletes the folder with everything in it, or the file, after a warning dialog. |
| `/status` | Agent status cards. |
| `/settings` | List of projects, a five-way theme picker and the section **Repository**: the connected repository with its branch and the state of the last push, the last commit with its author and its time, and the actions **Sync** (fetch the remote, rebase, publish), **Change Repo** (the list of the GitHub repositories, the same one the connect page uses) and **Logout** (the repository is disconnected, the sign-in stays). The logout asks first. |
| `/connect` | GitHub repository picker and connect progress. |

### 9.4 The modification time of a file

The clone of a workspace holds the whole history of the branch, not a shallow one: a shallow clone shows only the tip commit, so the last change of every file would read as the date of the tip. A git tree holds no modification time, so the last change of a file comes from the commit that touched it. One `git log` run per folder gives the date of every path in it; the newest commit wins. A file that was never committed has no commit date and falls back to the modification time of the working copy.

The value is transported as an ISO date in UTC and rendered in Berlin local time, so the result does not depend on the timezone of the browser: `2026-12-02 19:13 CET` in winter, `2026-07-01 12:00 CEST` in summer. The offset in the label tells the reader which one it is. A file without a readable date shows a placeholder.

In the inbox the time is the last column, right-aligned, behind the size.

### 9.5 File browser behaviours

- Files and folders are listed in separate groups, folders first.
- Each item can be selected with a checkbox; "select all" per group; **Escape** clears the selection.
- **Delete Files** deletes the selection or one item, after a confirmation dialog.
- A `.md` file opens in the document editor, a `.json` file opens in a read-only JSON viewer with a copy button, anything else links nowhere.
- **New File** creates a markdown file and navigates to it; **New Folder** creates a directory.
- Folder and file names are stripped to letters, digits, dashes and underscores before being sent.

Two views delete, and both ask first. The warning names the item and, for a folder, the number of files that go with it. **Cancel** is the safe default: nothing happens until **Delete** is pressed.

- The file view (`/docs/[...path]`) has a **Delete** button in its header. It removes the open file and returns to the browser the file was opened from. Unsaved changes are named in the warning.
- The folder tree (`/file-list`, and the same tree over `skills/` and `research/`) has a trash icon on every row, on the folder rows and on the file rows alike. It removes the folder with all its content, recursively, or the single file, and the tree is loaded again. A file without a viewer, such as an `.xml`, is deleted the same way, it only has no link to open.

The delete is a commit in the repository: the endpoint removes the file or the directory on disk and commits every changed path. The history of the repository keeps the file, the user interface offers no undo.

The way back after the delete is the route of the browser the user came from. The file list, the file explorer, the skills tree, the research tree, the folder browser and the inbox write their route into the session storage (`src/lib/explorer-path.ts`); the file view reads it and navigates there. Without a known browser the file view returns to the folder of the file.

The warning is placed in the window, not in the place it is written down. The `Dialog` renders into a portal on `document.body`: an ancestor with a `backdrop-filter` — every card of the app has one — creates a containing block for `position: fixed`, and a dialog inside such a card would sit in the middle of the card instead of the middle of the window. In a list that is longer than the window it would land below the fold.

**The folder views refresh themselves.** The inbox, the file list, the skills tree and the research tree load their folder again when the window regains focus and every 30 seconds while the page is visible. A tab in the background does not poll, and the request that is running is aborted when the view is closed. Only one request runs at a time, and a response that is older than the list on the screen is dropped, so a slow request cannot overwrite a newer list. The list is replaced in place: the folders the user opened stay open, because the rows keep their path as their key, and the scroll position stays where it was. A refresh that fails keeps the list on the screen and is tried again with the next one.

### 9.6 The frontmatter of a markdown file

A markdown file may open with a YAML frontmatter: the block between two `---` fences at the top of the file. It holds the metadata of the file — the name and the description of a skill — and is not part of the document.

The frontmatter is separated from the body before the markdown runs, so the `---` fences never render as rules and the YAML never renders as prose. The fields are shown as a list of key/value rows above the document, separated from it by a fence. A value that is not a string is shown as JSON, so a nested object stays on one line.

A file without frontmatter renders as before. An empty frontmatter renders as before. A block that cannot be read as YAML, or that is not a list of fields, is shown as it is in a monospace card, with the reason above it, and the document below it still renders.

The editor is untouched: it shows the file as it is, frontmatter included, and saving writes it back byte for byte. Only the read view parses the frontmatter.

The title of a document comes from the `name` or the `title` field of its frontmatter. The first `# ` heading and the file name are the fallbacks.

The `project.md` of a project is a markdown file like any other: its frontmatter holds the metadata of the project. The app owns `name`, `type` and `repo` there and keeps the keys it does not own — the `order` of the project on the overview survives every write of the metadata, and the editor writes the file back byte for byte, so it survives that, too.

The value of a field is a string. A date is written as `2026-01-24` or as `2026-01-24 10:22:03`; its parts are read and not its timestamp, so `2026-01-24` is the 24th of January everywhere and the timezone of the browser never shifts it. The tags of a field are written as one string of space separated `#tags`, as a list of tags or as a comma separated list — the `#` is not part of the tag. A list of links is written as a list of strings.

### 9.7 Themes

Five themes — Light, Dark, Forest, Desert and Mountain — defined as CSS custom properties in `src/app/globals.css`. The theme is stored in `localStorage` under `bb-theme`, applied as `data-theme` on `<html>`, and set by an inline script in the document head so there is no flash on load. The sidebar cycles through the themes; Settings offers all five at once.

### 9.8 Shared UI components

`Button` (five variants, three sizes, loading state), `Dialog` (Escape to close, click outside to close, the scroll of the page locked while open, rendered into a portal on the body so it is placed in the window), `EmptyState`, `ErrorPopup`, `PageHeader`, `AutoSaveIndicator` and its `useAutoSave` hook, `JsonViewer`.

### 9.9 Client state (`src/lib/store.ts`)

A Zustand store holds the projects, the ticket map keyed by `project/id`, the document list, the agent status list, the selected project, the sidebar collapsed flag and the last poll time. The document editor and the ticket detail page keep their edit buffers in local component state.

### 9.10 The pictures of a document

A picture that belongs to a document is stored in the folder next to it — `note.assets/photo.png` — and the link in the markdown is relative to the document. The browser cannot read that link: it would ask the server for a route under the path of the page, and that route does not exist. The picture of an uploaded screenshot stays an empty box.

The link is resolved against the folder of the document and turned into the route that serves the bytes of the file: `GET /api/fs/raw?path=<the path in the repository>` (section 12.3). The file in the link stays as it is, so the document stays portable and readable outside the app.

The rules live in `src/lib/image-links.ts` and are pure — the browser and the tests use the same ones.

- A relative link (`note.assets/photo.png`, `./photo.png`, `../folder/photo.png`) is resolved against the folder of the document and points at the raw route.
- A link with a scheme (`https://…`, `data:…`) and an absolute path (`/…`) stay as they are: the pictures of the web keep working.
- A link that climbs out of the workspace folder of the document (`../../etc/passwd`) is not turned into a raw route at all — nothing outside the repository is read.
- A picture that is not there — the file was deleted, or the link points at nothing — shows its alt text instead of an empty box.

The document editor and the ticket detail page tell the pipeline which document they render: the editor knows its path from the URL, the ticket page gets the path of its file from the content endpoint. The same rule works in both.

### 9.11 The reload of the page (`src/lib/reload.ts`)

Two helpers reload the page, and both load it in full. The router keeps the state of the client alive, so a router push would keep the stale connection state — a full load rebuilds it.

- `reloadToStartPage()` loads the start page `/` in full.
- `reloadToWorkspace()` loads the workspace `/inbox` in full. The connection lands here and not on the start page: the start page is the sign-in screen of a signed-out user, and a signed-in user that sees the "Sign in with GitHub" button there reads it as a lost session.

### 9.12 The markdown of a document

The markdown of a document runs through `react-markdown` with three plugins: `remark-gfm` for the tables, the strikethrough and the autolinks of GitHub, `remark-breaks` for the line breaks and `remarkHtmlTables` (`src/lib/remark-html-tables.ts`) for the raw HTML tables.

`remark-breaks` turns every soft break into a line break: a single newline in the file ends the line. The files in the workspace are written one line per logical line, so a file of the app reads the same in the app and in a text editor.

A raw HTML table of a file — a `<table>` with its `<tr>` and `<td>` rows — is turned into a table of the markdown, so a table that was written as HTML stays a table. The text of a cell is read without its tags and with its entities resolved.
---

## 10. Known gaps in the current code

The findings from the audit in `.audit/ledger.md` were worked through. What is left:

1. **The dev server binds to all interfaces.** `npm run dev` listens on `0.0.0.0:3333`, so the app is reachable from other machines. Change the host in `package.json` to `127.0.0.1` if that is not wanted.

---

## 11. Tests and checks

`npm run test:run` runs the suites that cover:

- the path guard (traversal, absolute paths, NUL bytes, symlink escapes, safe segments);
- configuration loading and startup validation;
- the session store (hashing, encryption, serialization, TTLs);
- GitHub OAuth and repository helpers, against a stubbed fetch;
- the git layer: repository helpers, the commit queue, the sync loop, the publish of a write, connect against real local git remotes;
- ticket parsing and serialising, and ticket scoping;
- the leave tracker and its durability;
- per-request workspace resolution;
- the API routes: the tree listing and GitHub repository listing;
- the contract of the API: every route of the app is named in section 12 with its method, its parameters and the shape of its answer, and every route of the contract is a route of the app;
- the React surfaces: the navigation spec, the sidebar links, the workspace root page, the workspace bulk delete, the loading screen, the document editor URLs, the ticket page;
- the fixes: the connected repository reaches the working tree, a connection without a repository path is refused, two tickets created at once get different numbers, files that are not tickets stay off the board, a phase move keeps the file and escapes the note, and the leave tracker database stays out of the repository;
- the pictures of a document: a relative link is resolved against the folder of the document and points at the raw route, a link of the web stays as it is, and a link out of the workspace shows its alt text.

`npm run lint`, `npm run typecheck` and `npm run build` are clean. The build runs the lint, the type check and the tests before it builds the app, so the build of Hostinger is the ci-gate of a branch.

The host rewrites the config of a Next.js app before the build: it copies the config of the repository next to it and puts a wrapper in its place. The copy tells that the rewrite happened, so the wrapper in the place of the file of the repository is skipped by the lint there (`eslint.config.mjs` ignores `next.config.ts` when the copy is next to it). At home the file of the repository is linted as every other file.

### 11.1 The version of a release (`scripts/release-version.mts`)

The version of a release is derived from the commits. The rules are the ones of BENTO-083: SemVer 2.0.0 with Conventional Commits as the driver. The script is the single place that knows them — the release workflow calls it, the tests hold it.

- Every conventional commit produces a release.
- `feat:` and `chore:` bump MINOR.
- Every other type (`fix:`, `docs:`, `perf:`, `refactor:`, `test:`, `build:`, `ci:`, `style:`, `revert:`, …) bumps PATCH.
- A `!` after the type or a `BREAKING CHANGE:` footer bumps MAJOR.
- Before `1.0.0` a breaking change bumps MINOR (SemVer §4).
- A commit without a type (a merge commit, for example) asks for no release, and so does the release commit of the workflow itself (`chore(release): the version X.Y.Z`).

---


---

## 12. The contract of the API

This section is the contract of the HTTP API of BentoBoard. It names every route of the app, the method it answers, the parameters it reads, the shape of its answer and the status codes it can answer with. It describes the routes as they are today, not as they should be. The contract lives in the repository of the app and travels with it: a route that changes and this section that changes belong into the same pull request. `src/test/api-contract.test.ts` holds the code to it — it reads every route file under `src/app/api`, and every route and method of the app must have a row in the tables below. A route that is missing fails the test, and a row that names a route the app does not have fails it as well.

### 12.1 The guarantees

These rules hold for every route of the app.

- **Every read comes from `HEAD`.** The tree, the content of a file, the hashes, the dates and the ticket lists are read out of the commit that is checked out, never out of the working copy on disk. The working copy is the staging area of the next write, the repository is the truth. A file that exists only in the working copy is invisible to the app.
- **Every write becomes a commit.** A write lands in the working copy, the changed paths are collected with `git status`, and the write is committed with a message naming the path and published to the remote right away (section 2.5). The answer of a write carries the new `hash` of the file. A write that changes nothing commits nothing and answers as if it had. The writes to the same workspace go through one queue, so two requests never fight over the git index.
- **Every path goes through the path guard.** A path may not be absolute, may not carry a NUL byte and may not climb out of the workspace with `..`. A single segment — a project name, a phase name, a ticket id — must match `^[A-Za-z0-9._-]+$` and may not be `.` or `..`. After the resolution the path must still be inside the workspace root, and for an existing path the real path (after following the symlinks) must be inside it too, which catches a symlink that points out of the workspace. An unsafe path answers 400, a symlink that escapes answers 403 (section 4.1).
- **A write into a file that changed answers 409.** The write carries the `expectedHash` of the content it read. When the file in the repository has a different hash now, the write is refused and the answer carries the `currentHash` of the file, so the client can read it again and try once more. A working copy that holds uncommitted changes is refused the same way: a change that is not committed yet is never lost.
- **A document outside the four workspace folders answers 403.** The documents of the app live in `bentoboard/projects`, `bentoboard/research`, `bentoboard/inbox` and `bentoboard/skills`. The document routes read and write only there; a path outside of them is refused, and the files of the user stay untouched.
- **The session decides who may work.** The routes that read or write the workspace need the session cookie `bb_session`. Without it a route answers 401; a session that ran out answers 401 as well, with a header that sends the browser back to the sign-in. A valid session without a connected repository answers 409.

### 12.2 The shape of an error answer

Every failed request answers with a JSON object that has an `error` key with the reason in words: `{ "error": string }`. The other keys are optional and depend on the failure.

- `error` — always there: the reason in words.
- `message` — a conflict: the reason in more detail.
- `currentHash` — a conflict: the hash of the file as it is in the repository now.
- `path` — the path of the request, when the failure belongs to one path.
- `maxSize` — a file that is too large: the limit in bytes.
- `allowed` — an image with a wrong format: the formats that are allowed.
- `slug`, `id`, `project`, `phase` — the identifier of the request, when the failure belongs to one.

The status codes: **400** for a malformed request (a missing parameter, a body that is not a JSON object, a value of the wrong type, an unsafe path), **401** for a missing or an ended session, **403** for a symlink out of the workspace and for a document outside the four workspace folders, **404** for a path or a ticket that does not exist, **409** for a conflict (a file that changed, a name that is taken, a missing connection) and **500** for an unexpected failure.

### 12.3 The routes of the filesystem

| Method | Route | Parameters | Answer | Errors |
|---|---|---|---|---|
| GET | `/api/fs/file-explorer` | query `path` — the folder to list, relative to the workspace root, empty for the root | a folder: `{ "path": string, "entries": [{ "name": string, "path": string, "type": "file" or "directory", "size": number, "modifiedAt": string }], "count": number }`; a file: the entry of the file itself. The explorer shows one level at a time, the file list has its own route with the whole tree. The date of an entry is the date of its last change — the same source the file list uses, so the two views tell the same story | 400 an unsafe path, 403 a symlink out of the workspace, 404 the path is not in the repository, 401 no session, 409 no repository connected, 500 |
| GET | `/api/fs/file-list` | query `path` — the folder the tree starts at, relative to the workspace root, empty for the root | `{ "path": string, "tree": [{ "path": string, "type": "directory" }], "count": number }` — a folder of the tree; a file of the tree is `{ "path": string, "type": "file", "size": number, "modifiedAt": string, "done": boolean }`. The tree starts at the repository root and holds every folder of the repository — no folder is treated specially, not even one that holds nothing but a `.gitkeep`. The `done` marker of a file lives in its frontmatter, only a markdown file can carry one. The date of a file comes out of the history of the repository, not out of the time of the working copy: a fresh clone gives every file the same time | 400 an unsafe path, 403 a symlink out of the workspace, 401 no session, 409 no repository connected, 500 |
| GET | `/api/fs/read` | query `path` — the file to read, relative to the workspace root | `{ "path": string, "content": string, "hash": string, "modifiedAt": string, "size": number }` | 400 the path is missing or the file is too large, 403 a symlink out of the workspace, 404 the file is not in the repository, 401 no session, 409 no repository connected, 500 |
| POST | `/api/fs/write` | body `path`, `content`, `expectedHash` | `{ "success": boolean, "path": string, "hash": string, "modifiedAt": string, "size": number }` | 400 the body is not JSON, a field is missing or the content is too large, 403 a symlink out of the workspace, 409 the file changed since it was read, 401 no session, 409 no repository connected, 500 |
| POST | `/api/fs/file` | body `path`, `content` — the content is optional and empty by default | `{ "success": boolean, "path": string, "modifiedAt": string }` | 400 the body is not JSON, a field is missing or the content is too large, 403 a symlink out of the workspace, 409 the file already exists, 401 no session, 409 no repository connected, 500 |
| POST | `/api/fs/mkdir` | body `path` | `{ "success": boolean, "path": string }` | 400 the body is not JSON or the path is missing, 403 a symlink out of the workspace, 409 the directory already exists, 401 no session, 409 no repository connected, 500 |
| DELETE | `/api/fs/delete` | body `path` | `{ "success": boolean, "path": string, "type": "file" or "directory" }` | 400 the body is not JSON, the path is missing or it is the root of the workspace, 403 a symlink out of the workspace, 404 the path is not in the repository, 401 no session, 409 no repository connected, 500 |
| GET | `/api/fs/raw` | query `path` — the file to read, relative to the workspace root | the bytes of the file — the header `content-type` holds the type of the file, there is no JSON body. The commits of the workspace are read in order: `HEAD` first, the remote ref of the branch second — a clone whose `HEAD` is behind the branch holds the file in the second one. The tree of the repository says how many bytes the blob holds: a blob that comes back shorter is a broken read, and the route answers with the error instead of `200` and no bytes | 400 the path is missing or the file is too large, 403 a symlink out of the workspace, 404 the file is not in the repository, 401 no session, 409 no repository connected, 500 |
| GET | `/api/fs/images` | query `document` — the document whose images are listed | `{ "folder": string, "images": [{ "path": string, "name": string, "size": number }] }` — the images live in the folder next to the document, the sibling `<name>.assets/` | 400 the document is missing, 403 a symlink out of the workspace, 401 no session, 409 no repository connected, 500 |
| POST | `/api/fs/images` | body `document`, `name`, `content` — the content is base64 | `{ "success": boolean, "path": string, "name": string, "link": string, "size": number }` — an upload is a commit like every other write, and the link of the picture goes into the document in the same commit, so a picture never sits in the repository without a link | 400 the body is not JSON, a field is missing, the image is empty, the image is too large or the format is not allowed, 403 a symlink out of the workspace, 401 no session, 409 no repository connected, 500 |
| DELETE | `/api/fs/images` | body `document`, `image`, `content`, `expectedHash` — the content is the document without the image | `{ "success": boolean, "path": string, "content": string, "hash": string }` — the image belongs to the folder of the document, nothing else can be deleted | 400 the body is not JSON, a field is missing or the image does not belong to the document, 403 a symlink out of the workspace, 409 the document changed since it was read, 401 no session, 409 no repository connected, 500 |

### 12.4 The routes of the documents

| Method | Route | Parameters | Answer | Errors |
|---|---|---|---|---|
| GET | `/api/docs/list` | query `category` — the workspace folder to filter by, empty for all of them | `{ "docs": [{ "path": string, "title": string, "category": string, "project": string, "modifiedAt": string }], "workspace": string, "count": number }` | 401 no session, 409 no repository connected, 500 |
| GET | `/api/docs/[...path]` | path `path` — the segments of the document, relative to the workspace root | `{ "path": string, "title": string, "content": string, "hash": string, "modifiedAt": string }` | 400 the path is invalid or the document is too large, 403 the document is outside the four workspace folders, 404 the document is not in the repository, 401 no session, 409 no repository connected, 500 |
| POST | `/api/docs/[...path]` | path `path` — the segments of the document; body `content`, `expectedHash` — the hash is optional for a new document and required for an existing one | `{ "success": boolean, "path": string, "hash": string, "modifiedAt": string }` | 400 the path is invalid, the content is missing or the content is too large, 403 the document is outside the four workspace folders, 409 the document changed since it was read, 401 no session, 409 no repository connected, 500 |

### 12.5 The routes of the board

| Method | Route | Parameters | Answer | Errors |
|---|---|---|---|---|
| GET | `/api/kanban/projects` | — | `{ "projects": [{ "slug": string, "name": string, "acronym": string, "color": string, "type": string, "repo": string, "order": number, "ticketCounts": { "phase": number }, "totalTickets": number }], "workspace": string }` | 401 no session, 409 no repository connected, 500 |
| POST | `/api/kanban/projects` | body `slug`, `type`, `repo` — the type and the repository are optional | `{ "success": boolean, "project": { "slug": string, "name": string, "acronym": string, "color": string, "type": string, "repo": string, "order": number } }` | 400 the body is not JSON, the name is not a safe segment, the type is not a short label or the repository is not a URL without the protocol, 403 a symlink out of the workspace, 409 the project already exists, 401 no session, 409 no repository connected, 500 |
| GET | `/api/kanban/tickets` | query `project` — the project to look at, `phase` — the phase to filter by, empty for all of them | `{ "project": string, "phase": string, "tickets": [{ "id": string, "title": string, "phase": string, "hash": string }] }` | 400 the project is not a safe segment or the phase is unknown, 401 no session, 409 no repository connected, 500 |
| POST | `/api/kanban/tickets` | body `project`, `title`, `phase` — the phase is `backlog` by default | `{ "success": boolean, "ticket": { "id": string, "project": string, "path": string, "filename": string, "title": string, "phase": string } }` | 400 the body is not JSON or a field is missing, 403 a symlink out of the workspace, 409 the ticket already exists, 401 no session, 409 no repository connected, 500 |
| GET | `/api/kanban/ticket/[project]/[id]` | path `project`, `id` — the id of the ticket, for example `DASH-019` | `{ "id": string, "ticket": { "id": string, "title": string, "phase": string, "description": string, "tasks": [{ "checked": boolean, "text": string }], "acceptanceCriteria": [{ "checked": boolean, "text": string }], "hash": string } }` | 400 the project or the id is invalid, 404 the ticket does not exist, 401 no session, 409 no repository connected, 500 |
| GET | `/api/kanban/ticket/[project]/[id]/content` | path `project`, `id` | `{ "id": string, "content": string, "hash": string, "path": string }` — `path` is the path of the ticket file in the repository | 400 the project or the id is invalid, 404 the ticket does not exist, 401 no session, 409 no repository connected, 500 |
| POST | `/api/kanban/ticket/[project]/[id]/content` | path `project`, `id`; body `content`, `expectedHash` | `{ "success": boolean, "id": string, "hash": string, "modifiedAt": string }` | 400 the project or the id is invalid, the body is not JSON, a field is missing or the content is too large, 404 the ticket does not exist, 403 a symlink out of the workspace, 409 the ticket changed since it was read, 401 no session, 409 no repository connected, 500 |
| POST | `/api/kanban/ticket/[project]/[id]/phase` | path `project`, `id`; body `phase`, `notes` — the notes are optional | `{ "success": boolean, "id": string, "fromPhase": string, "toPhase": string, "notes": string, "filePath": string, "modifiedAt": string }` | 400 the project or the id is invalid, the body is not JSON, the phase is unknown or the notes are not a string, 404 the ticket does not exist, 409 a ticket with that name already sits in the target phase, 403 a symlink out of the workspace, 401 no session, 409 no repository connected, 500 |
| POST | `/api/kanban/ticket/[project]/[id]/order` | path `project`, `id`; body `index` — the zero-based place in the lane | `{ "success": boolean, "id": string, "phase": string, "order": number, "normalized": boolean, "changed": number }` | 400 the project or the id is invalid, the body is not JSON, the index is not a number or the lane is a terminal one, 404 the ticket does not exist, 401 no session, 409 no repository connected, 500 |
| POST | `/api/kanban/project/[slug]/order` | path `slug` — the project to move; body `index` — the zero-based place in the list of the overview | `{ "success": boolean, "slug": string, "order": number, "normalized": boolean, "changed": number }` | 400 the slug is invalid, the body is not JSON or the index is not a number, 404 the project does not exist, 401 no session, 409 no repository connected, 500 |
| GET | `/api/kanban/horizons` | — | `{ "horizons": [{ "name": string, "tickets": [{ "id": string, "project": string, "phase": string, "title": string, "horizon": string, "description": string, "tasks": [{ "checked": boolean, "text": string, "line": number }] }] }] }` | 401 no session, 409 no repository connected, 500 |
| POST | `/api/kanban/horizons` | body `action` — `create`, `rename`, `remove` or `reorder`; `name` — the horizon to write; `newName` — the new name of a rename; `index` — the zero-based place of a reorder | `{ "success": boolean, "horizons": [{ "name": string, "tickets": [{ "id": string, "project": string, "phase": string, "title": string, "horizon": string, "description": string, "tasks": [{ "checked": boolean, "text": string, "line": number }] }] }] }` | 400 the body is not JSON, the name is not a plain name, the action is unknown or the index is not a number, 404 the horizon does not exist, 409 the horizon already exists, 401 no session, 409 no repository connected, 500 |
| GET | `/api/kanban/stats` | query `project` — the project to count | `{ "project": string, "stats": { "total": number, "byPhase": { "phase": number }, "completedTasks": number, "totalTasks": number, "byPriority": { "priority": number }, "averageTaskCompletion": number } }` | 400 the project is missing or not a safe segment, 404 the project does not exist, 401 no session, 409 no repository connected, 500 |

### 12.6 The routes of the leave tracker

| Method | Route | Parameters | Answer | Errors |
|---|---|---|---|---|
| GET | `/api/leave-tracker/entries` | query `path` — the file to look at, relative to the workspace root | with a path: `{ "entry": { "path": string, "status": string, "md5": string, "created_at": string, "done_at": string, "md5_at_done": string } }`; without a path: `{ "entries": [] }` | 400 the path is empty, 403 a symlink out of the workspace, 401 no session, 409 no repository connected, 500 |
| POST | `/api/leave-tracker/entries` | body `action`, `path` — the action is `done`, `open` or `keep-done` | `done` and `open`: `{ "entry": { "path": string, "status": string, "md5": string, "created_at": string }, "done": boolean, "hash": string }`; `keep-done`: `{ "entry": { "path": string, "status": string, "md5": string, "created_at": string } }` | 400 the body is not JSON, a field is missing, the action is unknown or the file is not a markdown file, 404 the file is not in the repository, 403 a symlink out of the workspace, 401 no session, 409 no repository connected, 500 |
| POST | `/api/leave-tracker/scan` | — | `{ "entries": [{ "path": string, "status": string, "md5": string, "created_at": string }] }` | 401 no session, 409 no repository connected, 500 |

### 12.7 The routes of the repository

| Method | Route | Parameters | Answer | Errors |
|---|---|---|---|---|
| GET | `/api/git/status` | — | `{ "repoPath": string, "branch": string, "ahead": number, "lastPushAt": string, "lastResult": "ok" or "failed" or "conflict" or "reset", "conflict": string, "error": string }`, or `null` when the login never synced | 401 no session, 500 |
| POST | `/api/git/sync` | — | `{ "status": { "repoPath": string, "branch": string, "ahead": number, "lastPushAt": string, "lastResult": "ok" or "failed" or "conflict" or "reset" } }` | 401 no session, 409 no repository connected, 500 |
| GET | `/api/git/last-commit` | — | `{ "commit": { "sha": string, "author": string, "date": string, "message": string } }`, or `{ "commit": null }` when the repository has no commit | 401 no session, 409 no repository connected, 500 |
| GET | `/api/status` | — | `{ "statuses": [{ "agent": string, "state": string, "currentTask": string, "progress": string, "blockers": string[], "inputFiles": string[], "outputFiles": string[], "updatedAt": string }], "workspace": string }` | 401 no session, 409 no repository connected, 500 |

### 12.8 The routes of GitHub and the session

| Method | Route | Parameters | Answer | Errors |
|---|---|---|---|---|
| GET | `/api/github/repos` | — | the list of the repositories: `[{ "id": number, "fullName": string, "name": string, "defaultBranch": string, "htmlUrl": string }]` | 401 no session, 409 the GitHub authorisation is missing, 502 GitHub does not answer |
| POST | `/api/github/connect` | body `repoId` — the id of the repository to connect | `{ "stage": "idle" or "cloning" or "migrating" or "ready" or "failed", "error": string, "project": string, "warning": string }`, answered with the status 202 | 400 the body is not JSON or the id is not a number, 401 no session, 409 the GitHub authorisation is missing or a connect job is already running, 404 the repository does not exist, 502 GitHub does not answer |
| GET | `/api/github/connect/status` | — | `{ "stage": "idle" or "cloning" or "migrating" or "ready" or "failed", "error": string, "project": string, "warning": string }` | 401 no session, 500 |
| GET | `/api/github/connection` | — | `{ "connected": boolean, "repository": string, "branch": string, "status": { "repoPath": string, "branch": string, "ahead": number, "lastPushAt": string, "lastResult": string } }` — the `status` is `null` when the login never synced | 401 no session, 500 |
| DELETE | `/api/github/connection` | — | `{ "success": boolean, "removed": string[] }` — the paths of the checkout that were deleted | 401 no session, 409 no repository connected, 500 |
| GET | `/api/me` | — | `{ "user": { "id": string, "login": string, "name": string, "avatarUrl": string }, "connected": boolean }` | 401 no session, 500 |
| POST | `/api/logout` | header `accept` — `application/json` asks for the answer as JSON | with the JSON header: `{ "success": boolean, "removed": string[] }`; without it: a redirect to `/` | 401 no session, 500 |
| GET | `/api/auth/github` | query `restart` — `1` drops a sign-in that is pending | a redirect to the authorisation of GitHub — the header `Location` holds the URL; when a sign-in is already in flight: the HTML of the pending page, with the header `content-type` | — |
| GET | `/api/auth/github/callback` | query `code`, `state` | a redirect to `/inbox` when a repository is connected, otherwise a redirect to `/connect` — the header `Location` holds the URL; a failure redirects to `/?auth=error` | — |

### 12.9 The route of the health check

The health check is public: it answers without a session cookie and without a connected repository. It reads no workspace and no repository — the answer carries the build metadata of the running build, the same values the version badge of the app shows.

| Method | Route | Parameters | Answer | Errors |
|---|---|---|---|---|
| GET | `/api/health` | — | `{ "application": string, "version": string, "commit": string }` | — |
