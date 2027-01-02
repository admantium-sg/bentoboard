# BentoBoard Development

This is the developer and operator manual for [BentoBoard](README.md). It covers setup, configuration, sessions, scripts, versioning, releases and the source layout. For behaviour details, see [SPEC.md](SPEC.md).

## Prerequisites

Install Node.js 22 and npm.

## Installation

```bash
npm install
```

## Configuration

Create `.env.local` in the project root, or copy `.env.example` and fill it in.

```env
BENTOBOARD_GITHUB_CLIENT_ID=your-client-id
BENTOBOARD_GITHUB_CLIENT_SECRET=your-client-secret
BENTOBOARD_APP_ORIGIN=http://localhost:3333
```

All three variables are required. `BENTOBOARD_APP_ORIGIN` is the URL you open in the browser. State-changing requests must use that origin. Register `<origin>/api/auth/github/callback` as the callback URL in your GitHub OAuth app. The app asks for `repo read:user`, so one sign-in grants both identity and repository access.

Optional variables are `BENTOBOARD_STATE_DIR` (default `$BENTOBOARD_ROOT_DIR/.bentoboard`, so `BENTOBOARD_ROOT_DIR` is required when it is unset), `BENTOBOARD_PUSH_INTERVAL_MS` (default `60000`, one minute — the loop that fetches the changes of the other writers), `BENTOBOARD_GIT_AUTHOR_NAME` and `BENTOBOARD_GIT_AUTHOR_EMAIL`. There is no local workspace mode and no Basic authentication. The standalone build does not include bundled study content.

The variables of the removed local mode — `BENTOBOARD_WORKSPACE_FOLDER` and `NEXT_PUBLIC_BENTOBOARD_WORKSPACE_FOLDER` — are no longer read. A configuration that still carries them fails at startup with a hint that names the replacement: set `BENTOBOARD_ROOT_DIR` to the folder that holds the workspace and remove the old variables.

## Sessions and the GitHub token

The sign-in is a GitHub OAuth sign-in. The session lives in the cookie `bb_session`: it is `httpOnly`, `secure` in production, `sameSite=strict` and it is valid for 8 hours. The cookie of the OAuth state (`bb_oauth_state`) stays `sameSite=lax`, because it comes back from GitHub with a navigation.

The session is bound to the sign-in. Every sign-in gets an id; the id is kept with the token, and every session of the login keeps the id of the sign-in it belongs to. A new sign-in ends the sessions of the earlier sign-in, so a stolen cookie of the earlier sign-in does not work any more. A refresh of the token (see below) keeps the id and therefore keeps the session.

The GitHub token is checked before it is used. A token with a known lifetime that ran out is expired without a call to GitHub; an otherwise valid token is confirmed against `https://api.github.com/user`, the result is cached for five minutes. A token that GitHub refuses is revoked. In both cases the request is answered with `401` and the session is dropped — the user has to sign in again.

A token that runs out is refreshed with the refresh token of the OAuth app (see `src/lib/auth/github-token.ts`). A refresh happens before a remote operation if the lifetime is known, and once more after a push fails with an authentication error. If there is no refresh token, or the refresh fails, the status line and the settings show `The GitHub sign-in expired — sign in again`.

## Development

Start the development server:

```bash
npm run dev
```

Open http://localhost:3333 in your browser.

## Production Build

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
| `npm run deploy` | Run ESLint, check the types, run the tests, then build the production app |
| `npm start` | Start the production server |
| `npm run stop` | Stop processes listening on ports 3333 and 3000 |
| `npm run restart` | Stop the server, then start the production server |
| `npm run rebuild` | Stop the server, remove `.next`, build, and start |
| `npm run lint` | Run ESLint |
| `npm run typecheck` | Check TypeScript types |
| `npm run test` | Run tests in watch mode |
| `npm run test:run` | Run tests once |
| `npm run test:coverage` | Run tests once and measure the coverage |

## Versioning

BentoBoard uses [Semantic Versioning 2.0.0](https://semver.org/spec/v2.0.0.html) with [Conventional Commits](https://www.conventionalcommits.org/) as the driver. Nobody bumps a version by hand — the release workflow reads the commits since the last release and derives the version from them:

| Commit | Bump | While `0.y.z` (initial development) |
|--------|------|-------------------------------------|
| `feat:` | MINOR | MINOR |
| `chore:` | MINOR | MINOR |
| `fix:` | PATCH | PATCH |
| `docs:` | PATCH | PATCH |
| any other type (`perf:`, `refactor:`, `test:`, `build:`, `ci:`, `style:`, `revert:`, …) | PATCH | PATCH |
| any type with `!` (e.g. `feat!:`) or a `BREAKING CHANGE:` footer | MAJOR | MINOR |
| `docs:`, `chore:`, `refactor:`, `test:`, `style:`, `perf:`, `build:`, `ci:` | none | none |

The strongest bump of all commits wins: MAJOR over MINOR over PATCH. Before `1.0.0` a breaking change bumps MINOR, not MAJOR — the rule of SemVer §4. A change is only breaking when the commit says so (`!` or `BREAKING CHANGE:`), never inferred.

The rules live in `scripts/release-version.mts`, and the tests hold them.

Every conventional commit asks for a release: `feat:` and `chore:` move the minor line, every other type moves the patch line. Only a commit without a type — a merge commit, for example — and the release commit of the workflow itself ask for no release.

The build reads the version and the short hash of the commit at build time (`next.config.ts`), and the app shows them as `v{major.minor.patch} • {short hash}` in the footer of the start page and in **Settings → Appearance**. A build without a git repository shows `dev` instead of the hash.

## Releases

Every merge into `main` with a releasable change becomes a release. The workflow `.github/workflows/release.yml` runs on the push to `main` and does the work — nobody has to remember a release step:

- The **version** comes from the commits since the last release (see [Versioning](#versioning)). The workflow writes it into `package.json` and the lock file, moves the notes of the `[Unreleased]` section of `CHANGELOG.md` under it and commits it as `chore(release): the version X.Y.Z` on `main`.
- The **tag** `vX.Y.Z` is annotated and points at that version commit.
- The **asset** is a zip of the source code of the version commit, built with `git archive` and named `bentoboard-vX.Y.Z-source.zip`. It holds the tracked source only — no `node_modules`, no `.next`, no secrets.
- The **notes** of the release are the body of the merged pull request. A pull request without a body falls back to the body of the merge commit.

The version of the release, of the tag and of `package.json` are always the same number, and the app shows it in the footer of the start page and in **Settings → Appearance**.

## Project Structure

```text
src/
├── app/            # Next.js app router pages and API routes
├── components/     # React components for kanban, layout, and UI
├── lib/            # State, security, parsers, and utilities
└── test/           # Vitest tests
```

## Tech Stack

- Framework: Next.js 16
- Language: TypeScript
- Drag and drop: @dnd-kit/core and @dnd-kit/sortable
- State: Zustand
- Markdown: react-markdown, remark-gfm, remark-breaks and yaml
- Utilities: date-fns and lucide-react
- Tests: Vitest and @vitest/coverage-v8
- CI: Node.js 22

Back to [README.md](README.md).
