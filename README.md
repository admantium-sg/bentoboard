# BentoBoard

BentoBoard is a kanban board with drag and drop, workspace-based project management, and Markdown editing.

## How BentoBoard uses your repository

In GitHub mode, BentoBoard works on a GitHub repository that you own. You sign in with
GitHub, grant the `repo` scope, and choose one of your repositories. BentoBoard clones that
repository over HTTPS and creates four folders at its root if they are missing: `kanban/`,
`research/`, `inbox/` and `drafts/`. The app uses the GitHub HTTPS API and the git CLI; it
does not call the `gh` command.

Each folder is a workspace. `kanban/` holds your boards, with one folder per project and
one folder per phase. `research/` holds research documents. `inbox/` holds items you
capture for later. `drafts/` holds documents you are working on.

The app reads those folders when it loads. It shows only the top level at first, so the
board opens quickly even when the repository is large. A loading screen shows which stage
is ready. Deeper folders and file contents load when you open them.

Every change you make in the app becomes one git commit. Commits accumulate on the server
and BentoBoard pushes all of them to GitHub every five minutes. Nothing is pushed without
your authorization, and the history in your repository records every change.

Run `npm run dev` with the local mode described in Configuration to work on a folder on
your own machine without GitHub.

## Features

- Drag and drop ticket management with @dnd-kit.
- Workspace and file management with a configurable workspace folder.
- Views for projects, ideas, drafts, tasks, inbox, research, and files.
- Markdown rendering with react-markdown and remark-gfm.
- Client state with Zustand.

## Tech Stack

- Framework: Next.js 16
- Language: TypeScript
- Drag and drop: @dnd-kit/core and @dnd-kit/sortable
- State: Zustand
- Markdown: react-markdown and remark-gfm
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
BENTOBOARD_WORKSPACE_FOLDER=/path/to/your/workspace
BENTOBOARD_AUTH_USER=your-user
BENTOBOARD_AUTH_PASSWORD=your-password
```

`BENTOBOARD_WORKSPACE_FOLDER` sets the folder that the server reads and writes in local mode. Set it to an absolute path that the server can access. The variable is required: when it is unset, BentoBoard refuses to start and says so. `BENTOBOARD_AUTH_USER` and `BENTOBOARD_AUTH_PASSWORD` are the app credentials. They are required as well: local mode serves the workspace over the network, so it refuses to start without them. The standalone build does not include bundled study content.

For GitHub mode set `BENTOBOARD_MODE=github`, `BENTOBOARD_APP_ORIGIN`, `BENTOBOARD_GITHUB_CLIENT_ID` and `BENTOBOARD_GITHUB_CLIENT_SECRET`. Register the callback URL `<origin>/api/auth/github/callback` in your GitHub OAuth app. Optional variables are `BENTOBOARD_GITHUB_URL` (API base, default `https://api.github.com`), `BENTOBOARD_STATE_DIR`, `BENTOBOARD_PUSH_INTERVAL_MS`, `BENTOBOARD_GIT_AUTHOR_NAME` and `BENTOBOARD_GIT_AUTHOR_EMAIL`. Local-mode workspace and Basic credential variables are ignored in GitHub mode.

### Development

Start the development server:

```bash
npm run dev
```

Open http://127.0.0.1:3333 in your browser.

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

## Project Structure

```text
src/
├── app/            # Next.js app router pages and API routes
├── components/     # React components for kanban, layout, and UI
├── lib/            # State, security, parsers, and utilities
└── test/           # Vitest tests
```
