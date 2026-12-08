# BentoBoard

BentoBoard is a kanban board with drag and drop, workspace-based project management, and Markdown editing.

## How BentoBoard uses your repository

In GitHub mode, BentoBoard works on a GitHub repository that you own. You sign in with GitHub, grant the `repo` scope, and choose one of your repositories. BentoBoard clones that repository over HTTPS and works with the folders it finds there: `projects/`, `research/`, `inbox/` and `skills/`. The app uses the GitHub HTTPS API and the git CLI; it does not call the `gh` command.

Each folder is a workspace. `projects/` holds your boards, with one folder per project and one folder per status. `research/` holds research documents. `inbox/` holds items you capture for later. `skills/` holds reusable knowledge for the project.

The choice of the repository happens on the connect page. A short instruction sits above the list and explains what the list is and what a click does. The progress of the connection stays inside the row you clicked: the spinner, the stage in a readable wording ("Cloning the repository", "Reading the repository", "Preparing the workspace", "Publishing the first commit"), the error and the **Retry** button. While a connection runs, the other rows are dimmed and cannot be clicked. When the connection succeeds, the row counts down — "Reloading app" with 3, 2, 1 — and then the start page is loaded anew, so the client state is rebuilt with the new connection.

The sidebar has a fixed menu. **Inbox** opens the flat list of the files of `inbox/`. **Projects** opens the boards overview at `/projects`, and a click on a project opens its kanban board. **Skills** and **Research** navigate the folders of `skills/` and `research/`. Below a divider the **File List** opens the whole tree of the repository, starting at its root, and the **File Explorer** opens the repository folder by folder, with breadcrumb, delete, new folder and new file — they are the only places where the folders of the repository root are visible. **Settings** sits at the bottom of the sidebar.

The settings hold the theme and the repository: the connected repository with its branch and the state of the last push, the last commit with its author and its time, and three actions — **Sync** fetches the remote and rebases the local changes, **Change Repo** picks another repository, **Logout** disconnects the repository and deletes its checkout on the server. The logout asks first and keeps the GitHub sign-in, so another repository can be picked right away.

Every row of a folder tree — the file list, the skills and the research — lights up on hover and carries a trash can. It deletes the file or the folder after a warning, also a file that has no viewer, such as an `.xml`. The deletion is a commit in the repository. File rows show the last change next to the size; the sort button on the count line switches the files of every folder between newest first and name order.

The menu is written down in `src/lib/navigation-spec.ts` and held in place by the spec gate in `src/test/navigation-spec.test.tsx` (`npm run test:spec`, also a job of the CI).

## How a board is laid out

Every project folder under `projects/` holds one lower-case folder per status:

```text
projects/default/
├── backlog/
├── to-do/
├── in-progress/
├── in-review/
├── pull-request/
├── blocked/
├── cancelled/
└── done/
```

The board draws one lane per status folder, and dragging a card to another lane moves the file to that folder and records the move in the ticket's Phase History table.

When you connect a repository, BentoBoard mirrors it as it is. A repository that already has a board stays untouched. A repository with content but without a board gets a project called `default` with the eight status folders, an empty repository also gets the workspace folders `projects/`, `research/`, `inbox/` and `skills/`.

A project can carry a `project.md` at its root, next to the status folders:

```text
projects/bentoboard/
├── project.md
├── backlog/
└── …
```

```markdown
---
name: bentoboard
type: dev
repo: github.com/admantium-sg/bentoboard
---

Goals and notes, free text.
```

The frontmatter holds `name`, `type` and `repo` — `name` is the slug, `type` a short label (`dev`, `org`, `arc`, any value renders, trimmed to three characters) and `repo` the code repository of a `dev` project, without the protocol. The overview shows the type as a chip on the card, the repository of a `dev` project above the ticket count, and an **Edit project** button opens the file in the markdown editor. A project without the file renders without a type.

A ticket is one markdown file inside a status folder. Its name gives the ticket id, the acronym and the number, so `DASH-019-dark-mode.md` is ticket `DASH-019` of acronym `DASH`. The body holds the title and the sections `Description`, `Tasks`, `Acceptance Criteria`, `Questions & Assumption Check`, `Metadata`, `Phase History` and `Attempts`. There is no frontmatter: everything a ticket knows lives in its name and its body.

The app reads those folders when it loads. It shows only the top level at first, so the board opens quickly even when the repository is large. A loading screen shows which stage is ready. Deeper folders and file contents load when you open them.

Every change you make in the app becomes one git commit, and the commit is pushed to GitHub right away — there is no push buffer and no waiting. The push happens in the background, so a save never waits for the network; the status line at the bottom of the sidebar shows the branch and the result of the last push. Nothing is pushed without your authorization, and the history in your repository records every change.

When the repository on GitHub moved ahead and the two cannot be merged, the app does not keep a diverged copy: it follows the repository on GitHub and drops the local copy. The status line names the files that conflicted.

The sign-in with GitHub expires after a while. The app keeps the lifetime of the token and refreshes it before a push when GitHub hands out a refresh token. When the token cannot be refreshed any more, the local commit stays and only the push fails; the status line and the settings page name the reason and offer a new sign-in.

The repository is the only source of truth. Every folder list, file list, document and ticket is read from the git objects of `HEAD`. The clone on the server is only the staging area that commits and pushes are made from; there is no local file view.

A change that another tool made on disk but did not commit stays invisible until the sync commits it, and the app refuses to overwrite it in the meantime.

## Features

- Drag and drop ticket management with @dnd-kit.
- Workspace and file management in a connected GitHub repository.
- Multi-select in the file list: a click on the background of a row selects it, the trash can of any row deletes the whole selection.
- Views for projects, inbox, research, skills, workspace folders, status and settings.
- A new board is created in the projects overview: the **New Project** button scaffolds `projects/<slug>/` with one folder per phase.
- A project carries its type and its code repository in `projects/<slug>/project.md`; the overview shows them on the card.
- Markdown rendering with react-markdown and remark-gfm.
- A single newline in a markdown file ends the line: the files of the workspace are written one line per logical line, so a block of labels stays a block of lines.
- YAML frontmatter is shown as a list of fields above the document, not as prose.
- Client state with Zustand.

## Tech Stack

- Framework: Next.js 16
- Language: TypeScript
- Drag and drop: @dnd-kit/core and @dnd-kit/sortable
- State: Zustand
- Markdown: react-markdown, remark-gfm, remark-breaks and yaml
- Utilities: date-fns and lucide-react
- Tests: Vitest and @vitest/coverage-v8
- CI: Node.js 22

## Getting Started

### Prerequisites

Install Node.js 22 and npm.

### Installation

```bash
npm install
```

### Configuration

Create `.env.local` in the project root, or copy `.env.example` and fill it in.

```env
BENTOBOARD_GITHUB_CLIENT_ID=your-client-id
BENTOBOARD_GITHUB_CLIENT_SECRET=your-client-secret
BENTOBOARD_APP_ORIGIN=http://localhost:3333
```

All three variables are required. `BENTOBOARD_APP_ORIGIN` is the URL you open in the browser. State-changing requests must use that origin. Register `<origin>/api/auth/github/callback` as the callback URL in your GitHub OAuth app. The app asks for `repo read:user`, so one sign-in grants both identity and repository access.

Optional variables are `BENTOBOARD_STATE_DIR` (default `$BENTOBOARD_ROOT_DIR/.bentoboard`, so `BENTOBOARD_ROOT_DIR` is required when it is unset), `BENTOBOARD_PUSH_INTERVAL_MS` (default `60000`, one minute — the loop that fetches the changes of the other writers), `BENTOBOARD_GIT_AUTHOR_NAME` and `BENTOBOARD_GIT_AUTHOR_EMAIL`. There is no local workspace mode and no Basic authentication. The standalone build does not include bundled study content.

The variables of the removed local mode — `BENTOBOARD_WORKSPACE_FOLDER` and `NEXT_PUBLIC_BENTOBOARD_WORKSPACE_FOLDER` — are no longer read. A configuration that still carries them fails at startup with a hint that names the replacement: set `BENTOBOARD_ROOT_DIR` to the folder that holds the workspace and remove the old variables.

### Sessions and the GitHub token

The sign-in is a GitHub OAuth sign-in. The session lives in the cookie `bb_session`: it is `httpOnly`, `secure` in production, `sameSite=strict` and it is valid for 8 hours. The cookie of the OAuth state (`bb_oauth_state`) stays `sameSite=lax`, because it comes back from GitHub with a navigation.

The session is bound to the sign-in. Every sign-in gets an id; the id is kept with the token, and every session of the login keeps the id of the sign-in it belongs to. A new sign-in ends the sessions of the earlier sign-in, so a stolen cookie of the earlier sign-in does not work any more. A refresh of the token (see below) keeps the id and therefore keeps the session.

The GitHub token is checked before it is used. A token with a known lifetime that ran out is expired without a call to GitHub; an otherwise valid token is confirmed against `https://api.github.com/user`, the result is cached for five minutes. A token that GitHub refuses is revoked. In both cases the request is answered with `401` and the session is dropped — the user has to sign in again.

A token that runs out is refreshed with the refresh token of the OAuth app (see `src/lib/auth/github-token.ts`). A refresh happens before a remote operation if the lifetime is known, and once more after a push fails with an authentication error. If there is no refresh token, or the refresh fails, the status line and the settings show `The GitHub sign-in expired — sign in again`.

### Development

Start the development server:

```bash
npm run dev
```

Open http://localhost:3333 in your browser.

### Production Build

Build and start the production server:

```bash
npm run build
npm start
```

## Available Scripts

| Command | Description |
|---------|-------------|
| `npm run dev` | Start the development server on port 3333 |
| `npm run build` | Build the production app |
| `npm start` | Start the production server |
| `npm run stop` | Stop processes listening on ports 3333 and 3000 |
| `npm run restart` | Stop the server, then start the production server |
| `npm run rebuild` | Stop the server, remove `.next`, build, and start |
| `npm run lint` | Run ESLint |
| `npm run typecheck` | Check TypeScript types |
| `npm run test` | Run tests in watch mode |
| `npm run test:run` | Run tests once |
| `npm run test:coverage` | Run tests once and check coverage thresholds |
| `npm run release:patch` | Bump the patch version, commit it and tag it |
| `npm run release:minor` | Bump the minor version, commit it and tag it |
| `npm run release:major` | Bump the major version, commit it and tag it |

## Versioning

BentoBoard uses [Semantic Versioning 2.0.0](https://semver.org/spec/v2.0.0.html). The version in
`package.json` is the single source of truth for `MAJOR.MINOR.PATCH`; the UI never keeps a second
number. A release is tagged `vX.Y.Z` on `main`, and the tag is checked against `package.json` by
the CI.

The commits follow [Conventional Commits](https://www.conventionalcommits.org/), and they decide
the bump:

| Commit | Release | While `0.y.z` (initial development) |
|--------|---------|-------------------------------------|
| `feat:` | MINOR | MINOR |
| `fix:` | PATCH | PATCH |
| any type with `!` (e.g. `feat!:`) or a `BREAKING CHANGE:` footer | MAJOR | MINOR |
| `docs:`, `chore:`, `refactor:`, `test:`, `style:`, `perf:` | none until batched | none until batched |

Before `1.0.0` anything may change, so a breaking change bumps MINOR instead of MAJOR. A change is
only breaking when the commit says so (`!` or `BREAKING CHANGE:`), never inferred.

The release step:

1. Move the notes of the `[Unreleased]` section of `CHANGELOG.md` under the new version.
2. Run `npm run release:patch`, `npm run release:minor` or `npm run release:major` — it writes the
   version into `package.json` and the lock file, without a tag.
3. Open the pull request. The merge into `main` creates the tag and the release — see
   [Releases](#releases).

The release commit is authored with the workspace identity, never with the `gh` login.

The build reads the version and the short hash of the commit at build time (`next.config.ts`),
and the app shows them as `v{major.minor.patch} • {short hash}` in the footer of the start page and
in **Settings → Appearance**. A build without a git repository shows `dev` instead of the hash.

## Releases

Every merge into `main` is a release. The workflow `.github/workflows/release.yml` runs on the push
to `main` and does the work — nobody has to remember a release step:

- The **version** comes from `package.json` on `main`. The pull request carries the bump, the
  `[Unreleased]` notes of `CHANGELOG.md` move under it. A merge that does not bump the version
  fails the workflow with a clear message — a version is never released twice.
- The **tag** `vX.Y.Z` is annotated and points at the merge commit.
- The **asset** is a zip of the source code of the merge commit, built with `git archive` and named
  `bentoboard-vX.Y.Z-source.zip`. It holds the tracked source only — no `node_modules`, no
  `.next`, no secrets.
- The **notes** of the release are the body of the merged pull request. A pull request without a
  body falls back to the body of the merge commit.

The version of the release, of the tag and of `package.json` are always the same number, and the
app shows it in the footer of the start page and in **Settings → Appearance**.

## Project Structure

```text
src/
├── app/            # Next.js app router pages and API routes
├── components/     # React components for kanban, layout, and UI
├── lib/            # State, security, parsers, and utilities
└── test/           # Vitest tests
```
