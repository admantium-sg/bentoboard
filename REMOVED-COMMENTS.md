# The removed comments and the place of their facts

Every comment block that the pull request `#142` removes out of the source, with the place where its fact lives now. The rows come out of the scanner of the TypeScript compiler, run over `main`: it finds every comment of every file of the pull request.

The place of a fact is the section of `SPEC.md` that carries the fact, or the code itself when the code carries the fact. A fact that only the comment held was written into `SPEC.md` before the comment was removed.

- Files: 219
- Removed blocks: 1784
- Line comments: 836
- JSDoc blocks: 878
- Block comments: 3
- JSX comments: 67

## The facts that moved into SPEC.md

The facts that no line of code could hold were written into `SPEC.md` before the comment that held them was removed:

- `SPEC.md §2.3` — the request guard of `src/proxy.ts`
- `SPEC.md §3.1` — the GitHub sign-in of `src/app/api/auth/github/`
- `SPEC.md §9.11` — the reload of the page of `src/lib/reload.ts`
- `SPEC.md §11` — the tests and checks of `eslint.config.mjs`
- `SPEC.md §12.3` to `§12.9` — the contract of the API, the routes of `src/app/api/**/route.ts`

## The checklist

| File | Line | Kind | The comment | The place of the fact |
|---|---|---|---|---|
| `eslint.config.mjs` | 6 | line | The host rewrites the config of a Next.js app before the build: it copies the | SPEC.md §11 |
| `eslint.config.mjs` | 7 | line | config of the repository next to it and puts a wrapper in its place. The copy | SPEC.md §11 |
| `eslint.config.mjs` | 8 | line | tells that the rewrite happened, so the wrapper in the place of the file of | SPEC.md §11 |
| `eslint.config.mjs` | 9 | line | the repository is skipped by the lint there. At home the file of the | SPEC.md §11 |
| `eslint.config.mjs` | 10 | line | repository is linted as every other file. | SPEC.md §11 |
| `eslint.config.mjs` | 16 | line | Override default ignores of eslint-config-next. | SPEC.md §11 |
| `eslint.config.mjs` | 18 | line | Default ignores of eslint-config-next: | SPEC.md §11 |
| `eslint.config.mjs` | 26 | line | The copy of the config that the host writes next to the config itself. | SPEC.md §11 |
| `eslint.config.mjs` | 28 | line | The wrapper of the host, in the place of the config of the repository. | SPEC.md §11 |
| `next.config.ts` | 6 | jsdoc | The version of package.json — the single source of truth for the release number. | the code |
| `next.config.ts` | 15 | line | A build without a package.json is broken in a different way. | the code |
| `next.config.ts` | 20 | jsdoc | The short hash of the build commit. A build without a git repository gets `dev`. | the code |
| `next.config.ts` | 31 | line | No git repository, no hash — the build still works. | the code |
| `next.config.ts` | 39 | line | The version of the build, as public build metadata. | the code |
| `next.config.ts` | 46 | line | The file list was the file explorer before, the file explorer was the workspace. | the code |
| `scripts/release-version.mts` | 1 | jsdoc |  | the code |
| `scripts/release-version.mts` | 23 | jsdoc | How far the version moves. | the code |
| `scripts/release-version.mts` | 26 | jsdoc | One commit of the history. | the code |
| `scripts/release-version.mts` | 32 | jsdoc | The plan of a release. | the code |
| `scripts/release-version.mts` | 34 | jsdoc | The version of the last release, the base of the bump. | the code |
| `scripts/release-version.mts` | 36 | jsdoc | The tag of the last release, empty when there is none. | the code |
| `scripts/release-version.mts` | 38 | jsdoc | The bump the commits ask for. | the code |
| `scripts/release-version.mts` | 40 | jsdoc | The new version, empty when there is no release. | the code |
| `scripts/release-version.mts` | 42 | jsdoc | False when the commits ask for no release at all. | the code |
| `scripts/release-version.mts` | 44 | jsdoc | The commits the plan is based on. | the code |
| `scripts/release-version.mts` | 50 | jsdoc |  | the code |
| `scripts/release-version.mts` | 64 | jsdoc |  | the code |
| `scripts/release-version.mts` | 73 | line | The release commit of the workflow never asks for a release — it would release forever. | the code |
| `scripts/release-version.mts` | 81 | jsdoc |  | the code |
| `scripts/release-version.mts` | 126 | jsdoc |  | the code |
| `scripts/release-version.mts` | 143 | jsdoc |  | the code |
| `scripts/release-version.mts` | 152 | jsdoc |  | the code |
| `scripts/release-version.mts` | 166 | jsdoc |  | the code |
| `scripts/release-version.mts` | 175 | jsdoc |  | the code |
| `scripts/release-version.mts` | 188 | jsdoc |  | the code |
| `scripts/release-version.mts` | 198 | jsdoc |  | the code |
| `src/app/(app)/connect/page.tsx` | 23 | jsdoc | The wording of a server stage. `queued` has none — the spinner says enough. | the code |
| `src/app/(app)/connect/page.tsx` | 55 | line | A connection runs until it fails; the other rows step back while it does. | the code |
| `src/app/(app)/connect/page.tsx` | 87 | line | The countdown runs after the connection succeeded. | the code |
| `src/app/(app)/connect/page.tsx` | 128 | line | A stage the server does not know is no failure: the job is simply not there. | the code |
| `src/app/(app)/connect/page.tsx` | 209 | block | The progress block is a fixed two-column grid: the spinner sits in a | the code |
| `src/app/(app)/connect/page.tsx` | 218 | block | The status spans both columns: the spinner sits in the narrow | the code |
| `src/app/(app)/connect/page.tsx` | 278 | block | No job is running on the server: the connection was never started | the code |
| `src/app/(app)/docs/[...path]/page.tsx` | 31 | jsdoc |  | the code |
| `src/app/(app)/docs/[...path]/page.tsx` | 52 | line | The path of the file comes from the URL. Its segments are encoded there; decoding them ... | the code |
| `src/app/(app)/docs/[...path]/page.tsx` | 53 | line | gives the path in the repository, encoding them again gives the URL of the API. | the code |
| `src/app/(app)/docs/[...path]/page.tsx` | 70 | line | The upload writes the document on the server. The editor does not take that | the code |
| `src/app/(app)/docs/[...path]/page.tsx` | 71 | line | write for the save of the user: the flag keeps the Save button usable. | the code |
| `src/app/(app)/docs/[...path]/page.tsx` | 78 | line | A counter that makes the document load again: a conflict reloads the file from the repo... | the code |
| `src/app/(app)/docs/[...path]/page.tsx` | 80 | line | The cursor of the textarea: an image that is dropped goes where the user writes. | the code |
| `src/app/(app)/docs/[...path]/page.tsx` | 100 | line | The marker of a done file lives in its frontmatter. | the code |
| `src/app/(app)/docs/[...path]/page.tsx` | 117 | jsdoc | The images of the document: every image in the folder next to it. | the code |
| `src/app/(app)/docs/[...path]/page.tsx` | 126 | line | The list of the images is not important enough to break the editor. | the code |
| `src/app/(app)/docs/[...path]/page.tsx` | 133 | line | The images are loaded in the background: the editor does not wait for them. | the code |
| `src/app/(app)/docs/[...path]/page.tsx` | 147 | jsdoc | The images are stored and the anchors are put into the document. | the code |
| `src/app/(app)/docs/[...path]/page.tsx` | 162 | line | The answer of the server carries the content of the document when it wrote | the code |
| `src/app/(app)/docs/[...path]/page.tsx` | 163 | line | it. Without that content the change of the editor stays unsaved. | the code |
| `src/app/(app)/docs/[...path]/page.tsx` | 173 | line | The document is written with the anchor in the same write as the picture: | the code |
| `src/app/(app)/docs/[...path]/page.tsx` | 174 | line | a picture never sits in the repository without a link to it. | the code |
| `src/app/(app)/docs/[...path]/page.tsx` | 190 | line | The document in the repository carries the anchor now. The editor shows | the code |
| `src/app/(app)/docs/[...path]/page.tsx` | 191 | line | that document, the Save of the user writes it once more. | the code |
| `src/app/(app)/docs/[...path]/page.tsx` | 195 | line | The anchor has to be seen: the editor shows the text with the picture in it. | the code |
| `src/app/(app)/docs/[...path]/page.tsx` | 208 | jsdoc | A file is dragged over the page: the drop zone shows itself. | the code |
| `src/app/(app)/docs/[...path]/page.tsx` | 217 | line | The pointer goes into a child of the page: the zone stays open. | the code |
| `src/app/(app)/docs/[...path]/page.tsx` | 223 | jsdoc | An image is dropped anywhere on the page: it is stored. | the code |
| `src/app/(app)/docs/[...path]/page.tsx` | 232 | jsdoc | An image is deleted: the file and every reference to it go away. | the code |
| `src/app/(app)/docs/[...path]/page.tsx` | 262 | line | The delete wrote the document: the change of the upload is in it. | the code |
| `src/app/(app)/docs/[...path]/page.tsx` | 282 | line | The server says why it refused; a bare "failed" leaves the user without a reason. | the code |
| `src/app/(app)/docs/[...path]/page.tsx` | 287 | line | The marker is in the file now: the content of the editor follows it. | the code |
| `src/app/(app)/docs/[...path]/page.tsx` | 294 | line | A failed request must be visible: without this the button looks dead. | the code |
| `src/app/(app)/docs/[...path]/page.tsx` | 308 | line | The server says why it refused; a bare "failed" leaves the user without a reason. | the code |
| `src/app/(app)/docs/[...path]/page.tsx` | 313 | line | The marker is gone: the content of the editor follows it. | the code |
| `src/app/(app)/docs/[...path]/page.tsx` | 320 | line | A failed request must be visible: without this the button looks dead. | the code |
| `src/app/(app)/docs/[...path]/page.tsx` | 325 | line | Determine base path and category from the doc path | the code |
| `src/app/(app)/docs/[...path]/page.tsx` | 359 | line | The user saved: the change of the upload is written. | the code |
| `src/app/(app)/docs/[...path]/page.tsx` | 383 | jsdoc |  | the code |
| `src/app/(app)/docs/[...path]/page.tsx` | 403 | line | The file in the repository is newer. The view follows it — the change is | the code |
| `src/app/(app)/docs/[...path]/page.tsx` | 404 | line | not written over it. | the code |
| `src/app/(app)/docs/[...path]/page.tsx` | 430 | jsdoc | The folder the file lives in; the file view returns there after the delete. | the code |
| `src/app/(app)/docs/[...path]/page.tsx` | 439 | line | The user opened the file in a file browser: it is where the file view returns to. | the code |
| `src/app/(app)/docs/[...path]/page.tsx` | 440 | line | Without a known browser the folder of the file is the way back. | the code |
| `src/app/(app)/docs/[...path]/page.tsx` | 449 | line | The editor holds a change that the repository does not carry: the upload the | the code |
| `src/app/(app)/docs/[...path]/page.tsx` | 450 | line | server wrote is in the repository, so it is no unsaved change of the user. | the code |
| `src/app/(app)/docs/[...path]/page.tsx` | 452 | line | The upload that the server wrote keeps the Save button usable: the change of | the code |
| `src/app/(app)/docs/[...path]/page.tsx` | 453 | line | the user is committed by the user, not by the upload. | the code |
| `src/app/(app)/docs/[...path]/page.tsx` | 456 | line | shortcut: it works only in the document view and does nothing while a dialog of the vie... | the code |
| `src/app/(app)/docs/[...path]/page.tsx` | 457 | jsdoc |  | the code |
| `src/app/(app)/docs/[...path]/page.tsx` | 472 | line | A dialog of the view has the keys: the shortcut waits until it is closed. | the code |
| `src/app/(app)/docs/[...path]/page.tsx` | 477 | line | The view has no text: there is nothing to save. | the code |
| `src/app/(app)/docs/[...path]/page.tsx` | 479 | line | The textarea must not get a newline from the shortcut. | the code |
| `src/app/(app)/docs/[...path]/page.tsx` | 481 | line | The Save button is disabled in the same cases. | the code |
| `src/app/(app)/docs/[...path]/page.tsx` | 488 | line | The text of the textarea must not get the letter of the shortcut. | the code |
| `src/app/(app)/docs/[...path]/page.tsx` | 490 | line | Opening the editor of an open editor changes nothing. | the code |
| `src/app/(app)/docs/[...path]/page.tsx` | 522 | jsx | {/* The drop zone: an image goes into the document, wherever it is dropped. */} | the code |
| `src/app/(app)/docs/[...path]/page.tsx` | 533 | jsx | {/* Header */} | the code |
| `src/app/(app)/docs/[...path]/page.tsx` | 569 | jsx | {/* One button, two appearances: the state of the file is in the button. */} | the code |
| `src/app/(app)/docs/[...path]/page.tsx` | 611 | jsx | {/* The state of the upload */} | the code |
| `src/app/(app)/docs/[...path]/page.tsx` | 620 | jsx | {/* Path */} | the code |
| `src/app/(app)/docs/[...path]/page.tsx` | 627 | jsx | {/* The images of the document */} | the code |
| `src/app/(app)/docs/[...path]/page.tsx` | 657 | jsx | {/* Content */} | the code |
| `src/app/(app)/file-explorer/[...path]/page.tsx` | 61 | line | Toggle selection for an item | the code |
| `src/app/(app)/file-explorer/[...path]/page.tsx` | 79 | line | Handle Escape key to clear selection | the code |
| `src/app/(app)/file-explorer/[...path]/page.tsx` | 90 | line | Extract the path of the folder from the URL | the code |
| `src/app/(app)/file-explorer/[...path]/page.tsx` | 91 | line | URL format: /file-explorer/{folder}/{subfolder}/{...} | the code |
| `src/app/(app)/file-explorer/[...path]/page.tsx` | 92 | line | The path of the folder comes from the URL: encoded there, decoded once here. | the code |
| `src/app/(app)/file-explorer/[...path]/page.tsx` | 123 | line | Fetch leave tracker entries | the code |
| `src/app/(app)/file-explorer/[...path]/page.tsx` | 132 | line | Show the dialog for a modified file in the folder being opened. | the code |
| `src/app/(app)/file-explorer/[...path]/page.tsx` | 149 | line | Get leave status for a file path | the code |
| `src/app/(app)/file-explorer/[...path]/page.tsx` | 154 | line | Leave status icon | the code |
| `src/app/(app)/file-explorer/[...path]/page.tsx` | 171 | line | Refresh entries | the code |
| `src/app/(app)/file-explorer/[...path]/page.tsx` | 202 | line | Refresh the directory | the code |
| `src/app/(app)/file-explorer/[...path]/page.tsx` | 237 | line | The attachments of the new file go into the assets folder of the file. | the code |
| `src/app/(app)/file-explorer/[...path]/page.tsx` | 243 | line | The link of every picture goes into the new file: the file is written with | the code |
| `src/app/(app)/file-explorer/[...path]/page.tsx` | 244 | line | the anchor in the same write as the picture. | the code |
| `src/app/(app)/file-explorer/[...path]/page.tsx` | 256 | line | The dialog stays open: the user sees why the images are missing. | the code |
| `src/app/(app)/file-explorer/[...path]/page.tsx` | 265 | line | Navigate to the new file | the code |
| `src/app/(app)/file-explorer/[...path]/page.tsx` | 290 | line | Refresh the directory | the code |
| `src/app/(app)/file-explorer/[...path]/page.tsx` | 303 | line | Get selected count for display | the code |
| `src/app/(app)/file-explorer/[...path]/page.tsx` | 306 | line | Get breadcrumb parts | the code |
| `src/app/(app)/file-explorer/[...path]/page.tsx` | 334 | line | Check if this is a JSON file (not a directory) | the code |
| `src/app/(app)/file-explorer/[...path]/page.tsx` | 337 | line | If it's a JSON file, show the JsonViewer | the code |
| `src/app/(app)/file-explorer/[...path]/page.tsx` | 399 | jsx | {/* Breadcrumb */} | the code |
| `src/app/(app)/file-explorer/[...path]/page.tsx` | 429 | jsx | {/* Directories */} | the code |
| `src/app/(app)/file-explorer/[...path]/page.tsx` | 485 | jsx | {/* Files */} | the code |
| `src/app/(app)/file-explorer/[...path]/page.tsx` | 558 | jsx | {/* New Folder Dialog */} | the code |
| `src/app/(app)/file-explorer/[...path]/page.tsx` | 596 | jsx | {/* New File Dialog */} | the code |
| `src/app/(app)/file-explorer/[...path]/page.tsx` | 656 | jsx | {/* Delete Confirmation Dialog */} | the code |
| `src/app/(app)/file-explorer/[...path]/page.tsx` | 691 | jsx | {/* Modified File Dialog */} | the code |
| `src/app/(app)/file-explorer/page.tsx` | 81 | line | A document of the workspace opens in the editor. A file of the user | the code |
| `src/app/(app)/file-explorer/page.tsx` | 82 | line | is no document of BentoBoard, so it stays plain text. | the code |
| `src/app/(app)/horizons/[name]/page.tsx` | 10 | jsdoc |  | the code |
| `src/app/(app)/inbox/page.tsx` | 46 | line | The order lives in a cookie: the list is loaded again every 30 s and the | the code |
| `src/app/(app)/inbox/page.tsx` | 47 | line | order of the user has to survive it. The rows are built on the client, so | the code |
| `src/app/(app)/inbox/page.tsx` | 48 | line | the order of the cookie causes no mismatch of the markup. | the code |
| `src/app/(app)/inbox/page.tsx` | 84 | line | The attachments of the new note go into the assets folder of the note. | the code |
| `src/app/(app)/inbox/page.tsx` | 91 | line | The link of every picture goes into the note: the note is written with | the code |
| `src/app/(app)/inbox/page.tsx` | 92 | line | the anchor in the same write as the picture. | the code |
| `src/app/(app)/inbox/page.tsx` | 108 | line | The dialog stays open: the user sees why the images are missing. | the code |
| `src/app/(app)/layout.tsx` | 13 | jsx | {/* Desktop sidebar */} | the code |
| `src/app/(app)/layout.tsx` | 18 | jsx | {/* Main content */} | the code |
| `src/app/(app)/layout.tsx` | 28 | jsx | {/* Mobile bottom nav */} | the code |
| `src/app/(app)/projects/[project]/page.tsx` | 47 | line | Refresh the board by incrementing the refresh key | the code |
| `src/app/(app)/projects/[project]/page.tsx` | 95 | jsx | {/* New Ticket Dialog */} | the code |
| `src/app/(app)/projects/[project]/ticket/[id]/page.tsx` | 88 | line | The horizons of the workspace — the list is read once. | the code |
| `src/app/(app)/projects/[project]/ticket/[id]/page.tsx` | 111 | line | The horizon of the ticket comes from the frontmatter of its file. | the code |
| `src/app/(app)/projects/[project]/ticket/[id]/page.tsx` | 169 | jsdoc |  | the code |
| `src/app/(app)/projects/[project]/ticket/[id]/page.tsx` | 208 | jsdoc |  | the code |
| `src/app/(app)/projects/[project]/ticket/[id]/page.tsx` | 245 | jsdoc | Set the horizon of the ticket — `null` clears it. | the code |
| `src/app/(app)/projects/[project]/ticket/[id]/page.tsx` | 255 | jsdoc | Create a new horizon and put the ticket into it. | the code |
| `src/app/(app)/projects/[project]/ticket/[id]/page.tsx` | 271 | line | A horizon that exists already (409) is not an error here — the ticket | the code |
| `src/app/(app)/projects/[project]/ticket/[id]/page.tsx` | 272 | line | is put into it all the same. | the code |
| `src/app/(app)/projects/[project]/ticket/[id]/page.tsx` | 287 | line | The horizons of the workspace — the horizon of the ticket is in the list | the code |
| `src/app/(app)/projects/[project]/ticket/[id]/page.tsx` | 288 | line | too, even when the registry does not know it (anymore). | the code |
| `src/app/(app)/projects/[project]/ticket/[id]/page.tsx` | 359 | jsx | {/* The horizon of the ticket: a horizon of the workspace or none. */} | the code |
| `src/app/(app)/projects/page.tsx` | 16 | jsdoc | The boards of the workspace. | the code |
| `src/app/(app)/projects/page.tsx` | 19 | jsdoc | The types a project can carry. Any other value renders too, trimmed to three characters. | the code |
| `src/app/(app)/projects/page.tsx` | 33 | jsdoc |  | the code |
| `src/app/(app)/projects/page.tsx` | 65 | jsdoc | The project that is dragged right now. | the code |
| `src/app/(app)/projects/page.tsx` | 71 | jsdoc | Read the list of the boards again — the order comes from the repository. | the code |
| `src/app/(app)/projects/page.tsx` | 93 | jsdoc | The slug of a project: lower case, no spaces, no special characters. | the code |
| `src/app/(app)/projects/page.tsx` | 122 | line | the new board is in the list right away | the code |
| `src/app/(app)/projects/page.tsx` | 137 | jsdoc |  | the code |
| `src/app/(app)/projects/page.tsx` | 155 | line | The list without the card that is moved. | the code |
| `src/app/(app)/projects/page.tsx` | 172 | line | The order is read again, so the cards keep their place after a reload. | the code |
| `src/app/(app)/research/page.tsx` | 154 | jsx | {/* New Folder Dialog */} | the code |
| `src/app/(app)/research/page.tsx` | 197 | jsx | {/* New File Dialog */} | the code |
| `src/app/(app)/settings/page.tsx` | 37 | jsdoc | Why the last push failed. | the code |
| `src/app/(app)/settings/page.tsx` | 75 | jsdoc | A note about a connection that is not running — no error, but worth a word. | the code |
| `src/app/(app)/settings/page.tsx` | 208 | line | A stage the server does not know is no failure: the job is simply not there. | the code |
| `src/app/(app)/settings/page.tsx` | 225 | line | No job is running on the server: the connection was never started or the | the code |
| `src/app/(app)/settings/page.tsx` | 226 | line | server lost it. Nothing failed — the repository can be connected again. | the code |
| `src/app/(app)/settings/page.tsx` | 238 | line | The one way out: the server deletes the sessions, the token, the connection and | the code |
| `src/app/(app)/settings/page.tsx` | 239 | line | the checkout, the browser goes back to the start page. | the code |
| `src/app/(app)/settings/page.tsx` | 263 | line | The reason of the last push, named for the user. | the code |
| `src/app/(app)/settings/page.tsx` | 307 | jsx | {/* Five-way picker */} | the code |
| `src/app/(app)/settings/page.tsx` | 332 | jsx | {/* The version of the build, right below the theme selector. */} | the code |
| `src/app/api/auth/github/callback/route.ts` | 41 | line | The lifetime of the token is kept with it: a session that outlives the token | SPEC.md §3.1 |
| `src/app/api/auth/github/callback/route.ts` | 42 | line | refreshes it instead of failing every push. The id of the sign-in binds the | SPEC.md §3.1 |
| `src/app/api/auth/github/callback/route.ts` | 43 | line | session to it: a later sign-in ends this session. | SPEC.md §3.1 |
| `src/app/api/auth/github/callback/route.ts` | 52 | line | A login that already has a connection record does not need the connect page: | SPEC.md §3.1 |
| `src/app/api/auth/github/callback/route.ts` | 53 | line | the workspace is there. The connect page is for a login without one. | SPEC.md §3.1 |
| `src/app/api/auth/github/route.ts` | 12 | jsdoc |  | SPEC.md §3.1 |
| `src/app/api/auth/github/route.ts` | 83 | line | The restart is the explicit way out of a pending sign-in. | SPEC.md §3.1 |
| `src/app/api/auth/github/route.ts` | 88 | line | The user asked for a new sign-in: the old state is dropped. | SPEC.md §3.1 |
| `src/app/api/auth/github/route.ts` | 93 | line | A sign-in is in flight. It is not overwritten silently. | SPEC.md §3.1 |
| `src/app/api/auth/github/route.ts` | 96 | line | The attempt was abandoned: the state is stale or unknown. The sign-in | SPEC.md §3.1 |
| `src/app/api/auth/github/route.ts` | 97 | line | starts again and the stale cookie is replaced. | SPEC.md §3.1 |
| `src/app/api/docs/[...path]/route.ts` | 21 | jsdoc |  | SPEC.md §12.4 |
| `src/app/api/docs/[...path]/route.ts` | 62 | line | The frontmatter carries the name of the file; the heading and the file name are the fal... | SPEC.md §12.4 |
| `src/app/api/docs/[...path]/route.ts` | 84 | jsdoc |  | SPEC.md §12.4 |
| `src/app/api/docs/[...path]/route.ts` | 129 | line | A conflict keeps the shape the editor knows: the reason and the hash of | SPEC.md §12.4 |
| `src/app/api/docs/[...path]/route.ts` | 130 | line | the file as it is in the repository now. | SPEC.md §12.4 |
| `src/app/api/docs/list/route.ts` | 50 | jsdoc |  | SPEC.md §12.4 |
| `src/app/api/docs/list/route.ts` | 88 | jsdoc |  | SPEC.md §12.4 |
| `src/app/api/fs/delete/route.ts` | 13 | jsdoc |  | SPEC.md §12.3 |
| `src/app/api/fs/file-explorer/route.ts` | 50 | line | The date of the entry is the date of its last change — the same source | SPEC.md §12.3 |
| `src/app/api/fs/file-explorer/route.ts` | 51 | line | as the file list uses, so the two views tell the same story. | SPEC.md §12.3 |
| `src/app/api/fs/file-explorer/route.ts` | 80 | jsdoc |  | SPEC.md §12.3 |
| `src/app/api/fs/file-list/route.ts` | 17 | jsdoc |  | SPEC.md §12.3 |
| `src/app/api/fs/file-list/route.ts` | 28 | jsdoc |  | SPEC.md §12.3 |
| `src/app/api/fs/file-list/route.ts` | 53 | line | The done marker is read out of HEAD, like the tree and the dates: the | SPEC.md §12.3 |
| `src/app/api/fs/file-list/route.ts` | 54 | line | working copy is the staging area, the repository is the truth. The | SPEC.md §12.3 |
| `src/app/api/fs/file-list/route.ts` | 55 | line | content of every markdown file is read in one go. | SPEC.md §12.3 |
| `src/app/api/fs/file-list/route.ts` | 71 | line | The folder that was asked for is the root of the tree, not a child. | SPEC.md §12.3 |
| `src/app/api/fs/file-list/route.ts` | 72 | line | The folders above it are not part of the answer either. | SPEC.md §12.3 |
| `src/app/api/fs/file-list/route.ts` | 78 | line | The date of the file comes out of the history of the repository — | SPEC.md §12.3 |
| `src/app/api/fs/file-list/route.ts` | 79 | line | the same source for every file. The time of the working copy is not | SPEC.md §12.3 |
| `src/app/api/fs/file-list/route.ts` | 80 | line | a fallback: a fresh clone gives every file the same time. | SPEC.md §12.3 |
| `src/app/api/fs/file/route.ts` | 14 | jsdoc |  | SPEC.md §12.3 |
| `src/app/api/fs/images/route.ts` | 25 | jsdoc |  | SPEC.md §12.3 |
| `src/app/api/fs/images/route.ts` | 40 | jsdoc | The write of the document that goes with an upload. | SPEC.md §12.3 |
| `src/app/api/fs/images/route.ts` | 42 | jsdoc | The text of the document before the anchor of the picture. | SPEC.md §12.3 |
| `src/app/api/fs/images/route.ts` | 44 | jsdoc | The text of the document after the anchor of the picture. | SPEC.md §12.3 |
| `src/app/api/fs/images/route.ts` | 46 | jsdoc | The alt text of the anchor. | SPEC.md §12.3 |
| `src/app/api/fs/images/route.ts` | 48 | jsdoc | The hash of the document as the client read it. | SPEC.md §12.3 |
| `src/app/api/fs/images/route.ts` | 52 | jsdoc |  | SPEC.md §12.3 |
| `src/app/api/fs/images/route.ts` | 73 | jsdoc | The images that are in the folder of a document — the folder of the workspace. | SPEC.md §12.3 |
| `src/app/api/fs/images/route.ts` | 79 | line | The folder is a tree of the workspace: its content is listed by the id of the | SPEC.md §12.3 |
| `src/app/api/fs/images/route.ts` | 80 | line | tree. The commits are read in order, so the list names the file that the raw | SPEC.md §12.3 |
| `src/app/api/fs/images/route.ts` | 81 | line | route serves. | SPEC.md §12.3 |
| `src/app/api/fs/images/route.ts` | 174 | line | The document that goes with the picture is checked before the picture is | SPEC.md §12.3 |
| `src/app/api/fs/images/route.ts` | 175 | line | written: a conflict must not leave an image in the working copy. | SPEC.md §12.3 |
| `src/app/api/fs/images/route.ts` | 191 | line | The document goes with the picture: its size is the size that the | SPEC.md §12.3 |
| `src/app/api/fs/images/route.ts` | 192 | line | route of the documents allows for a document. | SPEC.md §12.3 |
| `src/app/api/fs/images/route.ts` | 208 | line | The link of the picture goes into the document — in the same commit as | SPEC.md §12.3 |
| `src/app/api/fs/images/route.ts` | 209 | line | the picture, so a picture never sits in the repository without a link. | SPEC.md §12.3 |
| `src/app/api/fs/images/route.ts` | 267 | line | The image belongs to the folder of the document: nothing else can be deleted. | SPEC.md §12.3 |
| `src/app/api/fs/images/route.ts` | 280 | line | The document is the one the client read: a changed file is a conflict. | SPEC.md §12.3 |
| `src/app/api/fs/images/route.ts` | 296 | line | The document is saved without the references to the image. | SPEC.md §12.3 |
| `src/app/api/fs/mkdir/route.ts` | 13 | jsdoc |  | SPEC.md §12.3 |
| `src/app/api/fs/raw/route.ts` | 11 | jsdoc |  | SPEC.md §12.3 |
| `src/app/api/fs/raw/route.ts` | 37 | jsdoc |  | SPEC.md §12.3 |
| `src/app/api/fs/raw/route.ts` | 48 | jsdoc |  | SPEC.md §12.3 |
| `src/app/api/fs/raw/route.ts` | 72 | line | Use the workspace handle: Git may need its credentials to fetch a missing blob. | SPEC.md §12.3 |
| `src/app/api/fs/raw/route.ts` | 74 | line | The path of the file in the repository, the way the list of the | SPEC.md §12.3 |
| `src/app/api/fs/raw/route.ts` | 75 | line | attachments computes it: the route serves the bytes of the file that | SPEC.md §12.3 |
| `src/app/api/fs/raw/route.ts` | 76 | line | the list names. | SPEC.md §12.3 |
| `src/app/api/fs/raw/route.ts` | 85 | line | The working copy of the workspace: the app writes a file into it before | SPEC.md §12.3 |
| `src/app/api/fs/raw/route.ts` | 86 | line | the commit that holds it exists. | SPEC.md §12.3 |
| `src/app/api/fs/raw/route.ts` | 113 | line | The bytes that go out are named in the response and in the log: a browser | SPEC.md §12.3 |
| `src/app/api/fs/raw/route.ts` | 114 | line | that cannot show the picture says how many bytes the route has sent. | SPEC.md §12.3 |
| `src/app/api/fs/raw/route.ts` | 117 | line | The tree of the repository says how many bytes the blob holds. A blob | SPEC.md §12.3 |
| `src/app/api/fs/raw/route.ts` | 118 | line | that comes back shorter — empty, usually — is a broken read: an | SPEC.md §12.3 |
| `src/app/api/fs/raw/route.ts` | 119 | line | answer of `200 image/png` with no bytes shows nothing in the browser | SPEC.md §12.3 |
| `src/app/api/fs/raw/route.ts` | 120 | line | and hides the cause. The route says it instead. | SPEC.md §12.3 |
| `src/app/api/fs/read/route.ts` | 11 | jsdoc |  | SPEC.md §12.3 |
| `src/app/api/fs/write/route.ts` | 14 | jsdoc |  | SPEC.md §12.3 |
| `src/app/api/fs/write/route.ts` | 64 | line | A change in the working copy that is not committed yet must not be lost. | SPEC.md §12.3 |
| `src/app/api/git/last-commit/route.ts` | 16 | jsdoc |  | SPEC.md §12.7 |
| `src/app/api/git/sync/route.ts` | 9 | jsdoc |  | SPEC.md §12.7 |
| `src/app/api/github/connection/route.ts` | 10 | jsdoc |  | SPEC.md §12.8 |
| `src/app/api/github/connection/route.ts` | 33 | jsdoc |  | SPEC.md §12.8 |
| `src/app/api/health/route.ts` | 5 | jsdoc |  | SPEC.md §12.9 |
| `src/app/api/kanban/horizons/route.ts` | 37 | jsdoc | The horizon of the ticket — the key of its frontmatter. | SPEC.md §12.5 |
| `src/app/api/kanban/horizons/route.ts` | 46 | jsdoc |  | SPEC.md §12.5 |
| `src/app/api/kanban/horizons/route.ts` | 78 | jsdoc |  | SPEC.md §12.5 |
| `src/app/api/kanban/horizons/route.ts` | 113 | jsdoc |  | SPEC.md §12.5 |
| `src/app/api/kanban/horizons/route.ts` | 123 | line | The read waits for a write of the workspace that is running: a rename | SPEC.md §12.5 |
| `src/app/api/kanban/horizons/route.ts` | 124 | line | writes the registry and the member files, and a read in between would | SPEC.md §12.5 |
| `src/app/api/kanban/horizons/route.ts` | 125 | line | see the new names with the old members. | SPEC.md §12.5 |
| `src/app/api/kanban/horizons/route.ts` | 149 | jsdoc |  | SPEC.md §12.5 |
| `src/app/api/kanban/horizons/route.ts` | 217 | line | The registry of the horizons and the members of a horizon are written | SPEC.md §12.5 |
| `src/app/api/kanban/horizons/route.ts` | 218 | line | as one transaction as far as it can be: a step that fails restores the | SPEC.md §12.5 |
| `src/app/api/kanban/horizons/route.ts` | 219 | line | files it changed — the registry and the members, in both directions. | SPEC.md §12.5 |
| `src/app/api/kanban/horizons/route.ts` | 220 | line |  | SPEC.md §12.5 |
| `src/app/api/kanban/horizons/route.ts` | 221 | line | The order of the writes leaves no ticket that names a horizon the | SPEC.md §12.5 |
| `src/app/api/kanban/horizons/route.ts` | 222 | line | registry does not carry: a rename writes the registry first and puts | SPEC.md §12.5 |
| `src/app/api/kanban/horizons/route.ts` | 223 | line | the old name next to the new one, so a ticket of the old horizon stays | SPEC.md §12.5 |
| `src/app/api/kanban/horizons/route.ts` | 224 | line | covered while the members are written; a remove writes the members | SPEC.md §12.5 |
| `src/app/api/kanban/horizons/route.ts` | 225 | line | first, so a ticket of the removed horizon names nothing while the | SPEC.md §12.5 |
| `src/app/api/kanban/horizons/route.ts` | 226 | line | registry still carries it. A horizon without a member is the lesser | SPEC.md §12.5 |
| `src/app/api/kanban/horizons/route.ts` | 227 | line | evil. | SPEC.md §12.5 |
| `src/app/api/kanban/horizons/route.ts` | 229 | line | The content of the registry before the write: the file goes back to it | SPEC.md §12.5 |
| `src/app/api/kanban/horizons/route.ts` | 230 | line | when a step of the write fails. | SPEC.md §12.5 |
| `src/app/api/kanban/horizons/route.ts` | 239 | line | The new name enters the registry before the members are written and | SPEC.md §12.5 |
| `src/app/api/kanban/horizons/route.ts` | 240 | line | the old name stands next to it: a ticket never names a horizon that | SPEC.md §12.5 |
| `src/app/api/kanban/horizons/route.ts` | 241 | line | the registry does not carry. | SPEC.md §12.5 |
| `src/app/api/kanban/horizons/route.ts` | 246 | line | The tickets of a horizon that is renamed or removed: the key of every | SPEC.md §12.5 |
| `src/app/api/kanban/horizons/route.ts` | 247 | line | member is written again — the file is read at the moment of the write, | SPEC.md §12.5 |
| `src/app/api/kanban/horizons/route.ts` | 248 | line | so a file that changed in the meantime keeps the change of the user. | SPEC.md §12.5 |
| `src/app/api/kanban/horizons/route.ts` | 260 | line | The registry of the horizons. | SPEC.md §12.5 |
| `src/app/api/kanban/horizons/route.ts` | 264 | line | A step of the write failed: the files it changed go back to the | SPEC.md §12.5 |
| `src/app/api/kanban/horizons/route.ts` | 265 | line | content they had, so the registry and the tickets do not drift apart. | SPEC.md §12.5 |
| `src/app/api/kanban/horizons/route.ts` | 266 | line | A restore that fails does not stop the other restores, and the error | SPEC.md §12.5 |
| `src/app/api/kanban/horizons/route.ts` | 267 | line | of the failed step is the one that is reported. | SPEC.md §12.5 |
| `src/app/api/kanban/horizons/route.ts` | 268 | line |  | SPEC.md §12.5 |
| `src/app/api/kanban/horizons/route.ts` | 269 | line | The members go back first: a ticket that names the old horizon again | SPEC.md §12.5 |
| `src/app/api/kanban/horizons/route.ts` | 270 | line | is covered by the registry as long as it carries the old name. | SPEC.md §12.5 |
| `src/app/api/kanban/horizons/route.ts` | 271 | line |  | SPEC.md §12.5 |
| `src/app/api/kanban/horizons/route.ts` | 272 | line | The rollback covers a failed write, not a crash between two writes. | SPEC.md §12.5 |
| `src/app/api/kanban/horizons/route.ts` | 298 | line | The list is read again after the write, so the answer carries the | SPEC.md §12.5 |
| `src/app/api/kanban/horizons/route.ts` | 299 | line | members of every horizon as they are now. | SPEC.md §12.5 |
| `src/app/api/kanban/horizons/route.ts` | 320 | jsdoc | Write a file of the workspace without a half-written file in the working copy. | SPEC.md §12.5 |
| `src/app/api/kanban/horizons/route.ts` | 334 | jsdoc |  | SPEC.md §12.5 |
| `src/app/api/kanban/horizons/route.ts` | 357 | line | The file of the working copy is the truth — it can carry a change of | SPEC.md §12.5 |
| `src/app/api/kanban/horizons/route.ts` | 358 | line | the user that is not committed yet. | SPEC.md §12.5 |
| `src/app/api/kanban/project/[slug]/order/route.ts` | 30 | jsdoc |  | SPEC.md §12.5 |
| `src/app/api/kanban/project/[slug]/order/route.ts` | 71 | line | The place the project takes in the list, counted from the top. | SPEC.md §12.5 |
| `src/app/api/kanban/project/[slug]/order/route.ts` | 76 | line | The files that change: the moved project — or the whole list, when the | SPEC.md §12.5 |
| `src/app/api/kanban/project/[slug]/order/route.ts` | 77 | line | orders have to be normalized. | SPEC.md §12.5 |
| `src/app/api/kanban/project/[slug]/order/route.ts` | 127 | line | The working copy goes back to the state before the write. | SPEC.md §12.5 |
| `src/app/api/kanban/project/[slug]/order/route.ts` | 150 | jsdoc |  | SPEC.md §12.5 |
| `src/app/api/kanban/projects/route.ts` | 31 | jsdoc | The type of a project: a short label, at most three characters are shown. | SPEC.md §12.5 |
| `src/app/api/kanban/projects/route.ts` | 34 | jsdoc | The repository of a project: a URL without the protocol. | SPEC.md §12.5 |
| `src/app/api/kanban/projects/route.ts` | 37 | jsdoc |  | SPEC.md §12.5 |
| `src/app/api/kanban/projects/route.ts` | 61 | line | Generate project name from slug | SPEC.md §12.5 |
| `src/app/api/kanban/projects/route.ts` | 64 | line | Extract acronym from slug (first letters or specific pattern) | SPEC.md §12.5 |
| `src/app/api/kanban/projects/route.ts` | 67 | line | Generate color from project name | SPEC.md §12.5 |
| `src/app/api/kanban/projects/route.ts` | 84 | line | The order of the overview: the projects with an order come first, the | SPEC.md §12.5 |
| `src/app/api/kanban/projects/route.ts` | 85 | line | projects without one keep their alphabetical place behind them. | SPEC.md §12.5 |
| `src/app/api/kanban/projects/route.ts` | 103 | jsdoc |  | SPEC.md §12.5 |
| `src/app/api/kanban/projects/route.ts` | 119 | line | The type is a short label, the repository belongs to a `dev` project. | SPEC.md §12.5 |
| `src/app/api/kanban/projects/route.ts` | 145 | line | Every phase folder gets a `.gitkeep`, an empty folder is not tracked by git. | SPEC.md §12.5 |
| `src/app/api/kanban/projects/route.ts` | 155 | line | The metadata of the project: the type, the repository and its place | SPEC.md §12.5 |
| `src/app/api/kanban/projects/route.ts` | 156 | line | in the order of the overview. A new project lands at the end of the | SPEC.md §12.5 |
| `src/app/api/kanban/projects/route.ts` | 157 | line | list — it gets the smallest key of the list minus one. | SPEC.md §12.5 |
| `src/app/api/kanban/projects/route.ts` | 177 | line | A half-built project is removed again; the repository keeps what was committed. | SPEC.md §12.5 |
| `src/app/api/kanban/projects/route.ts` | 194 | jsdoc | The name of a project, derived from its slug. | SPEC.md §12.5 |
| `src/app/api/kanban/projects/route.ts` | 202 | jsdoc | The acronym of a project, derived from its slug. | SPEC.md §12.5 |
| `src/app/api/kanban/projects/route.ts` | 208 | jsdoc |  | SPEC.md §12.5 |
| `src/app/api/kanban/projects/route.ts` | 213 | line | Blue | SPEC.md §12.5 |
| `src/app/api/kanban/projects/route.ts` | 214 | line | Purple | SPEC.md §12.5 |
| `src/app/api/kanban/projects/route.ts` | 215 | line | Pink | SPEC.md §12.5 |
| `src/app/api/kanban/projects/route.ts` | 216 | line | Amber | SPEC.md §12.5 |
| `src/app/api/kanban/projects/route.ts` | 217 | line | Emerald | SPEC.md §12.5 |
| `src/app/api/kanban/projects/route.ts` | 218 | line | Cyan | SPEC.md §12.5 |
| `src/app/api/kanban/projects/route.ts` | 219 | line | Red | SPEC.md §12.5 |
| `src/app/api/kanban/projects/route.ts` | 220 | line | Indigo | SPEC.md §12.5 |
| `src/app/api/kanban/stats/route.ts` | 19 | jsdoc |  | SPEC.md §12.5 |
| `src/app/api/kanban/stats/route.ts` | 54 | line | Skip files that can't be read | SPEC.md §12.5 |
| `src/app/api/kanban/stats/route.ts` | 58 | line | Calculate average task completion percentage | SPEC.md §12.5 |
| `src/app/api/kanban/stats/route.ts` | 66 | jsdoc |  | SPEC.md §12.5 |
| `src/app/api/kanban/ticket/[project]/[id]/content/route.ts` | 21 | jsdoc |  | SPEC.md §12.5 |
| `src/app/api/kanban/ticket/[project]/[id]/content/route.ts` | 55 | jsdoc |  | SPEC.md §12.5 |
| `src/app/api/kanban/ticket/[project]/[id]/content/route.ts` | 99 | line | A change in the working copy that is not committed yet must not be lost. | SPEC.md §12.5 |
| `src/app/api/kanban/ticket/[project]/[id]/order/route.ts` | 30 | jsdoc | The content of the file in HEAD — the content the write is based on. | SPEC.md §12.5 |
| `src/app/api/kanban/ticket/[project]/[id]/order/route.ts` | 34 | jsdoc |  | SPEC.md §12.5 |
| `src/app/api/kanban/ticket/[project]/[id]/order/route.ts` | 76 | line | The terminal lanes are ordered by the date the card entered them. | SPEC.md §12.5 |
| `src/app/api/kanban/ticket/[project]/[id]/order/route.ts` | 93 | line | The files that change: the moved card — or the whole lane, when the | SPEC.md §12.5 |
| `src/app/api/kanban/ticket/[project]/[id]/order/route.ts` | 94 | line | ranks have to be normalized. | SPEC.md §12.5 |
| `src/app/api/kanban/ticket/[project]/[id]/order/route.ts` | 117 | line | A change in the working copy that is not committed yet must not be lost. | SPEC.md §12.5 |
| `src/app/api/kanban/ticket/[project]/[id]/order/route.ts` | 164 | line | The working copy goes back to the state before the write. | SPEC.md §12.5 |
| `src/app/api/kanban/ticket/[project]/[id]/order/route.ts` | 187 | jsdoc | The path of a ticket inside the repository. | SPEC.md §12.5 |
| `src/app/api/kanban/ticket/[project]/[id]/phase/route.ts` | 49 | jsdoc |  | SPEC.md §12.5 |
| `src/app/api/kanban/ticket/[project]/[id]/phase/route.ts` | 86 | line | A change in the working copy that is not committed yet must not be lost. | SPEC.md §12.5 |
| `src/app/api/kanban/ticket/[project]/[id]/phase/route.ts` | 87 | line | The move writes the content of HEAD into the new lane — the refusal | SPEC.md §12.5 |
| `src/app/api/kanban/ticket/[project]/[id]/phase/route.ts` | 88 | line | comes before the move, so the file keeps its place and its content. | SPEC.md §12.5 |
| `src/app/api/kanban/ticket/[project]/[id]/phase/route.ts` | 118 | line | Every row carries a note: the note of the request when the move brings | SPEC.md §12.5 |
| `src/app/api/kanban/ticket/[project]/[id]/phase/route.ts` | 119 | line | one, otherwise the phase the ticket came from. A row without a note | SPEC.md §12.5 |
| `src/app/api/kanban/ticket/[project]/[id]/phase/route.ts` | 120 | line | hides the reason of a return (the gate of the board). | SPEC.md §12.5 |
| `src/app/api/kanban/ticket/[project]/[id]/phase/route.ts` | 124 | line | The card lands on top of its new lane: it gets the largest key of | SPEC.md §12.5 |
| `src/app/api/kanban/ticket/[project]/[id]/phase/route.ts` | 125 | line | the lane plus one, in the same write as the phase history. A card | SPEC.md §12.5 |
| `src/app/api/kanban/ticket/[project]/[id]/phase/route.ts` | 126 | line | that comes back from `done` gets a fresh rank this way. | SPEC.md §12.5 |
| `src/app/api/kanban/ticket/[project]/[id]/phase/route.ts` | 133 | line | The working copy is behind the repository, write the ticket back first. | SPEC.md §12.5 |
| `src/app/api/kanban/ticket/[project]/[id]/phase/route.ts` | 137 | line | Move first, then replace the moved file through a temp file, so the ticket is | SPEC.md §12.5 |
| `src/app/api/kanban/ticket/[project]/[id]/phase/route.ts` | 138 | line | never left half written. | SPEC.md §12.5 |
| `src/app/api/kanban/ticket/[project]/[id]/route.ts` | 12 | jsdoc |  | SPEC.md §12.5 |
| `src/app/api/kanban/tickets/route.ts` | 47 | jsdoc |  | SPEC.md §12.5 |
| `src/app/api/kanban/tickets/route.ts` | 83 | line | The lane order: the cards of a lane are sorted by their rank, the two | SPEC.md §12.5 |
| `src/app/api/kanban/tickets/route.ts` | 84 | line | terminal lanes by the date the card entered them. | SPEC.md §12.5 |
| `src/app/api/kanban/tickets/route.ts` | 99 | jsdoc |  | SPEC.md §12.5 |
| `src/app/api/kanban/tickets/route.ts` | 120 | line | The number is picked inside the queue, so two parallel creates cannot pick the | SPEC.md §12.5 |
| `src/app/api/kanban/tickets/route.ts` | 121 | line | same number. The numbers come from the repository. | SPEC.md §12.5 |
| `src/app/api/kanban/tickets/route.ts` | 144 | line | The new card lands on top of its lane: it gets the largest key of the | SPEC.md §12.5 |
| `src/app/api/kanban/tickets/route.ts` | 145 | line | lane plus one, in the write that creates the file. | SPEC.md §12.5 |
| `src/app/api/leave-tracker/entries/route.ts` | 12 | jsdoc |  | SPEC.md §12.6 |
| `src/app/api/leave-tracker/entries/route.ts` | 39 | jsdoc |  | SPEC.md §12.6 |
| `src/app/api/leave-tracker/entries/route.ts` | 80 | line | The marker is already there: the file is in the wanted state. | SPEC.md §12.6 |
| `src/app/api/leave-tracker/entries/route.ts` | 92 | line | The local database is bookkeeping: a failure to write it must not undo | SPEC.md §12.6 |
| `src/app/api/leave-tracker/entries/route.ts` | 93 | line | the marker that is already in the file. | SPEC.md §12.6 |
| `src/app/api/leave-tracker/entries/route.ts` | 133 | line | The user gets the real reason: a failed mark has to say why. | SPEC.md §12.6 |
| `src/app/api/leave-tracker/scan/route.ts` | 7 | jsdoc |  | SPEC.md §12.6 |
| `src/app/api/logout/route.ts` | 9 | jsdoc |  | SPEC.md §12.8 |
| `src/app/api/logout/route.ts` | 22 | line | The logout works everywhere: every session of the login is gone, a stolen cookie | SPEC.md §12.8 |
| `src/app/api/logout/route.ts` | 23 | line | does not work any more. | SPEC.md §12.8 |
| `src/app/api/status/route.ts` | 18 | jsdoc |  | SPEC.md §12.7 |
| `src/app/api/status/route.ts` | 49 | line | Normalize field names (some use camelCase, some use snake_case) | SPEC.md §12.7 |
| `src/app/api/status/route.ts` | 65 | line | Sort by updated time (newest first) | SPEC.md §12.7 |
| `src/app/layout.tsx` | 23 | jsx | {/* Inline script runs before React hydrates — eliminates theme flash */} | the code |
| `src/components/files/AttachmentThumbnail.tsx` | 5 | jsdoc |  | the code |
| `src/components/files/AttachmentThumbnail.tsx` | 29 | line | eslint-disable-next-line @next/next/no-img-element -- the bytes come from the raw route... | the code |
| `src/components/files/DeleteDialog.tsx` | 7 | jsdoc | The dialog is only rendered when this is true. | the code |
| `src/components/files/DeleteDialog.tsx` | 9 | jsdoc | Close the dialog without deleting. | the code |
| `src/components/files/DeleteDialog.tsx` | 11 | jsdoc | Delete the item. Called after the confirmation. | the code |
| `src/components/files/DeleteDialog.tsx` | 13 | jsdoc | Name of the item, e.g. `research` or `notes.md`. | the code |
| `src/components/files/DeleteDialog.tsx` | 15 | jsdoc | What is deleted: a single file or a folder with its content. | the code |
| `src/components/files/DeleteDialog.tsx` | 17 | jsdoc | Number of files inside the folder. | the code |
| `src/components/files/DeleteDialog.tsx` | 19 | jsdoc | True while the delete request runs. | the code |
| `src/components/files/DeleteDialog.tsx` | 21 | jsdoc | An extra warning, e.g. about unsaved changes. | the code |
| `src/components/files/DeleteDialog.tsx` | 23 | jsdoc | The dialog is about a selection, not about a single item. | the code |
| `src/components/files/DeleteDialog.tsx` | 27 | jsdoc |  | the code |
| `src/components/files/FolderTree.tsx` | 17 | jsdoc | Filter by name; folders that lead to a match are kept. | the code |
| `src/components/files/FolderTree.tsx` | 19 | jsdoc | Repository folder the tree was loaded from, e.g. `skills`. | the code |
| `src/components/files/FolderTree.tsx` | 21 | jsdoc | Called after an item was deleted, to load the tree again. | the code |
| `src/components/files/FolderTree.tsx` | 25 | jsdoc | The item the delete dialog is about. | the code |
| `src/components/files/FolderTree.tsx` | 31 | jsdoc | The delete of a selection: a list of paths, no single item. | the code |
| `src/components/files/FolderTree.tsx` | 48 | jsdoc | Number of files in a folder and in everything below it. | the code |
| `src/components/files/FolderTree.tsx` | 54 | jsdoc |  | the code |
| `src/components/files/FolderTree.tsx` | 65 | line | Explicit open/closed decisions of the user. A folder without an entry | the code |
| `src/components/files/FolderTree.tsx` | 66 | line | follows its default: the first level is open, deeper levels are closed. | the code |
| `src/components/files/FolderTree.tsx` | 78 | line | The escape key clears the selection. | the code |
| `src/components/files/FolderTree.tsx` | 95 | jsdoc | Path of a node in the repository, with the root folder in front. | the code |
| `src/components/files/FolderTree.tsx` | 100 | line | A selection wins: the trash can of any row deletes everything that is selected. | the code |
| `src/components/files/FolderTree.tsx` | 111 | jsdoc | A click on the row background selects the row; the name and the trash can do not. | the code |
| `src/components/files/FolderTree.tsx` | 118 | jsdoc | The row is selected when its path is in the selection. | the code |
| `src/components/files/FolderTree.tsx` | 163 | line | A done file stands on a lighter background; a selected row keeps | the code |
| `src/components/files/FolderTree.tsx` | 164 | line | its own background. | the code |
| `src/components/files/ImagePicker.tsx` | 7 | jsdoc | The images the user has picked. | the code |
| `src/components/files/ImagePicker.tsx` | 9 | jsdoc | The picked images replace the list. | the code |
| `src/components/files/ImagePicker.tsx` | 11 | jsdoc | The name of the button. | the code |
| `src/components/files/ImagePicker.tsx` | 16 | jsdoc |  | the code |
| `src/components/files/ImagePicker.tsx` | 28 | line | The input is emptied, so the same file can be picked again. | the code |
| `src/components/files/SortToggle.tsx` | 6 | jsdoc | The files are sorted by their modification time. | the code |
| `src/components/files/SortToggle.tsx` | 8 | jsdoc | Switch the order. | the code |
| `src/components/files/SortToggle.tsx` | 10 | jsdoc | Always visible — the file list hides the button until the row is hovered. | the code |
| `src/components/files/SortToggle.tsx` | 12 | jsdoc | Extra classes for the place of the button. | the code |
| `src/components/files/SortToggle.tsx` | 16 | jsdoc |  | the code |
| `src/components/kanban/Board.tsx` | 29 | jsdoc |  | the code |
| `src/components/kanban/Board.tsx` | 48 | jsdoc | The horizon that narrows the lanes — `all` shows every ticket of the board. | the code |
| `src/components/kanban/Board.tsx` | 51 | jsdoc | The scroll position of the board — kept across a refresh of the tickets. | the code |
| `src/components/kanban/Board.tsx` | 55 | jsdoc | The lanes that are folded into a slim bar — a state of every lane on its own. | the code |
| `src/components/kanban/Board.tsx` | 58 | jsdoc |  | the code |
| `src/components/kanban/Board.tsx` | 72 | jsdoc |  | the code |
| `src/components/kanban/Board.tsx` | 89 | jsdoc |  | the code |
| `src/components/kanban/Board.tsx` | 107 | jsdoc |  | the code |
| `src/components/kanban/Board.tsx` | 119 | line | The scroll of the browser is smooth: `element.scrollLeft` is still 0 | the code |
| `src/components/kanban/Board.tsx` | 120 | line | here. The target is the position that is kept. | the code |
| `src/components/kanban/Board.tsx` | 134 | jsdoc |  | the code |
| `src/components/kanban/Board.tsx` | 145 | jsdoc |  | the code |
| `src/components/kanban/Board.tsx` | 163 | line | The board cannot scroll in that direction: the edges are read again, | the code |
| `src/components/kanban/Board.tsx` | 164 | line | the board may have become narrower since the last read. | the code |
| `src/components/kanban/Board.tsx` | 207 | jsdoc | Read the board again, without the spinner of the first load. | the code |
| `src/components/kanban/Board.tsx` | 212 | jsdoc |  | the code |
| `src/components/kanban/Board.tsx` | 237 | jsdoc |  | the code |
| `src/components/kanban/Board.tsx` | 268 | line | A chosen horizon narrows the lanes to the tickets of this board | the code |
| `src/components/kanban/Board.tsx` | 269 | line | that are in it. | the code |
| `src/components/kanban/Board.tsx` | 283 | jsdoc |  | the code |
| `src/components/kanban/Board.tsx` | 297 | line | The index is counted in the lane of the project: a board that is | the code |
| `src/components/kanban/Board.tsx` | 298 | line | narrowed by a horizon writes the place of the card in the whole lane, | the code |
| `src/components/kanban/Board.tsx` | 299 | line | so the hidden cards of the other horizons keep their place. | the code |
| `src/components/kanban/Board.tsx` | 336 | line | A card that is dropped on a folded lane is refused: the lane is a bar, | the code |
| `src/components/kanban/Board.tsx` | 337 | line | the card would fall into the lane next to it and change its phase | the code |
| `src/components/kanban/Board.tsx` | 338 | line | without a warning. | the code |
| `src/components/kanban/Board.tsx` | 346 | line | A drop on a card of the same lane: the card changes its place in the | the code |
| `src/components/kanban/Board.tsx` | 347 | line | lane, the rank of the card is written. | the code |
| `src/components/kanban/BoardToolbar.tsx` | 8 | jsdoc | Can the board scroll to the left? | the code |
| `src/components/kanban/BoardToolbar.tsx` | 10 | jsdoc | Can the board scroll to the right? | the code |
| `src/components/kanban/BoardToolbar.tsx` | 12 | jsdoc | A click on an arrow scrolls the board by about one lane. | the code |
| `src/components/kanban/BoardToolbar.tsx` | 16 | jsdoc |  | the code |
| `src/components/kanban/BoardToolbar.tsx` | 61 | jsdoc |  | the code |
| `src/components/kanban/CardSizeSelector.tsx` | 9 | jsdoc |  | the code |
| `src/components/kanban/Column.tsx` | 13 | jsdoc | The click of the marker of a task — the board writes the file. | the code |
| `src/components/kanban/Column.tsx` | 15 | jsdoc | The cards name their project — the board of a horizon holds the cards of many boards. | the code |
| `src/components/kanban/Column.tsx` | 17 | jsdoc | The lane is folded into a slim bar: its cards are not on the screen. | the code |
| `src/components/kanban/Column.tsx` | 19 | jsdoc | The user folds the lane or unfolds it — every lane has its own state. | the code |
| `src/components/kanban/Column.tsx` | 23 | jsdoc |  | the code |
| `src/components/kanban/Column.tsx` | 45 | line | A folded lane is not a drop target: a card cannot be dropped into it. | the code |
| `src/components/kanban/Column.tsx` | 49 | line | The bar of a folded lane knows that it is a bar: a card that is dropped | the code |
| `src/components/kanban/Column.tsx` | 50 | line | on it is refused, it does not fall into the lane next to it. | the code |
| `src/components/kanban/Column.tsx` | 60 | jsdoc |  | the code |
| `src/components/kanban/Column.tsx` | 88 | line | A folded lane is a slim bar with the colour of the phase, the name of the | the code |
| `src/components/kanban/Column.tsx` | 89 | line | phase written along it and the number of the cards. A click unfolds it. | the code |
| `src/components/kanban/Column.tsx` | 107 | line | The name of the phase wears the text colour of the theme: the | the code |
| `src/components/kanban/Column.tsx` | 108 | line | colour of the phase on a tint of it does not reach the contrast | the code |
| `src/components/kanban/Column.tsx` | 109 | line | of 4.5:1 in the light theme. | the code |
| `src/components/kanban/Column.tsx` | 127 | line | The lane has a width of its own: a card of the lane stays readable. The | the code |
| `src/components/kanban/Column.tsx` | 128 | line | lane does not grow with the window — the rest of the window stays empty | the code |
| `src/components/kanban/Column.tsx` | 129 | line | instead of stretching a lane. | the code |
| `src/components/kanban/Column.tsx` | 140 | jsx | {/* Column Header */} | the code |
| `src/components/kanban/Column.tsx` | 161 | jsx | {/* Drop Zone */} | the code |
| `src/components/kanban/HorizonBoard.tsx` | 19 | jsdoc | A ticket that belongs to a horizon — the answer of the API of the horizons. | the code |
| `src/components/kanban/HorizonBoard.tsx` | 28 | jsdoc | The horizons of the workspace with their members. | the code |
| `src/components/kanban/HorizonBoard.tsx` | 34 | jsdoc |  | the code |
| `src/components/kanban/HorizonBoard.tsx` | 64 | jsdoc |  | the code |
| `src/components/kanban/HorizonBoard.tsx` | 76 | jsdoc | The reason why the horizon could not be read — null when it could. | the code |
| `src/components/kanban/HorizonBoard.tsx` | 83 | jsdoc | Read the edges of the scroller — the arrows follow the scroll position. | the code |
| `src/components/kanban/HorizonBoard.tsx` | 98 | jsdoc | Scroll the board by about one lane. | the code |
| `src/components/kanban/HorizonBoard.tsx` | 115 | jsdoc |  | the code |
| `src/components/kanban/HorizonBoard.tsx` | 147 | line | The horizon of the card is the horizon of the member — the card | the code |
| `src/components/kanban/HorizonBoard.tsx` | 148 | line | wears its pill. | the code |
| `src/components/kanban/HorizonBoard.tsx` | 163 | line | A failed read is not a missing horizon — the two answers are apart, | the code |
| `src/components/kanban/HorizonBoard.tsx` | 164 | line | so the user is told that the horizons could not be read. | the code |
| `src/components/kanban/HorizonBoard.tsx` | 178 | jsdoc | The lanes of the board: the eight lanes, the cards of their members. | the code |
| `src/components/kanban/HorizonBoard.tsx` | 196 | jsdoc |  | the code |
| `src/components/kanban/HorizonSelector.tsx` | 5 | jsdoc |  | the code |
| `src/components/kanban/HorizonSelector.tsx` | 15 | jsdoc | The horizon that is shown — `ALL_HORIZONS` shows every ticket of the board. | the code |
| `src/components/kanban/HorizonSelector.tsx` | 17 | jsdoc | A horizon is chosen. | the code |
| `src/components/kanban/HorizonSelector.tsx` | 21 | jsdoc |  | the code |
| `src/components/kanban/HorizonSelector.tsx` | 34 | jsdoc |  | the code |
| `src/components/kanban/HorizonSelector.tsx` | 52 | line | The board stays as it is: without the list of the horizons the | the code |
| `src/components/kanban/HorizonSelector.tsx` | 53 | line | selector shows `all` only. | the code |
| `src/components/kanban/HorizonSelector.tsx` | 63 | line | A horizon that is chosen and no longer exists stays in the list, so the | the code |
| `src/components/kanban/HorizonSelector.tsx` | 64 | line | selector does not jump back to `all` under the user. The value that shows | the code |
| `src/components/kanban/HorizonSelector.tsx` | 65 | line | every ticket is no horizon of the list — a hand-written registry cannot | the code |
| `src/components/kanban/HorizonSelector.tsx` | 66 | line | put it into the list twice. | the code |
| `src/components/kanban/TicketCard.tsx` | 15 | jsdoc | The click of the marker of a task — the board writes the file. | the code |
| `src/components/kanban/TicketCard.tsx` | 17 | jsdoc | The card names its project — the board of a horizon holds the cards of many boards. | the code |
| `src/components/kanban/TicketCard.tsx` | 21 | jsdoc |  | the code |
| `src/components/kanban/TicketCard.tsx` | 75 | line | Every card is a drop target of its own: a card that is dropped on | the code |
| `src/components/kanban/TicketCard.tsx` | 76 | line | another card takes its place in the lane. | the code |
| `src/components/kanban/TicketCard.tsx` | 88 | line | Calculate task completion | the code |
| `src/components/kanban/TicketCard.tsx` | 93 | line | Calculate acceptance criteria completion | the code |
| `src/components/kanban/TicketCard.tsx` | 98 | line | The creation date of the ticket and its newest phase entry. Both are | the code |
| `src/components/kanban/TicketCard.tsx` | 99 | line | found by their date, because the order of the phase history differs | the code |
| `src/components/kanban/TicketCard.tsx` | 100 | line | between the files of the board and the files it writes itself. | the code |
| `src/components/kanban/TicketCard.tsx` | 103 | line | The newest entries of the phase history. The array of the board holds | the code |
| `src/components/kanban/TicketCard.tsx` | 104 | line | the newest entry first, a hand written file the oldest — the entries are | the code |
| `src/components/kanban/TicketCard.tsx` | 105 | line | found by their date. | the code |
| `src/components/kanban/TicketCard.tsx` | 114 | line | The priority of the ticket as a pill. `blocker` and `high` wear the loud | the code |
| `src/components/kanban/TicketCard.tsx` | 115 | line | colors of the house style, `medium` and `low` the quiet chip. | the code |
| `src/components/kanban/TicketCard.tsx` | 124 | line | The horizon of the ticket. A ticket without a horizon wears no pill. | the code |
| `src/components/kanban/TicketCard.tsx` | 144 | jsx | {/* Drag Handle */} | the code |
| `src/components/kanban/TicketCard.tsx` | 155 | jsx | {/* Content */} | the code |
| `src/components/kanban/TicketCard.tsx` | 158 | jsx | {/* Header */} | the code |
| `src/components/kanban/TicketCard.tsx` | 185 | jsx | {/* The horizon of the ticket: a pill on the top row, right-aligned. */} | the code |
| `src/components/kanban/TicketCard.tsx` | 197 | jsx | {/* Title — the card keeps its width: the title is clamped, the full text is in the too... | the code |
| `src/components/kanban/TicketCard.tsx` | 208 | jsx | {/* Description — the compact card shows three lines, the full card four. */} | the code |
| `src/components/kanban/TicketCard.tsx` | 221 | jsx | {/* Tasks — the full card lists the tasks, the compact card shows only the status. */} | the code |
| `src/components/kanban/TicketCard.tsx` | 282 | jsx | {/* Acceptance Criteria — only the full card shows them. */} | the code |
| `src/components/kanban/TicketCard.tsx` | 342 | jsx | {/* Questions — only the full card shows them. */} | the code |
| `src/components/kanban/TicketCard.tsx` | 366 | jsx | {/* Phase History — the compact card shows the newest entry, the full card the newest t... | the code |
| `src/components/kanban/TicketCard.tsx` | 404 | jsx | {/* Metadata */} | the code |
| `src/components/layout/AuthRedirect.tsx` | 7 | jsdoc |  | the code |
| `src/components/layout/AuthRedirect.tsx` | 21 | line | A hard navigation: the app shell of the signed-in user goes away with it. | the code |
| `src/components/layout/ContentWidth.tsx` | 7 | jsdoc |  | the code |
| `src/components/layout/Landing.tsx` | 24 | jsx | {/* The session is read in the browser: a live session shows the workspace | the code |
| `src/components/layout/Landing.tsx` | 28 | jsx | {/* The preview: a plain image, so the start page needs no image optimizer. */} | the code |
| `src/components/layout/Landing.tsx` | 30 | jsx | {/* eslint-disable-next-line @next/next/no-img-element -- the app has no image optimize... | the code |
| `src/components/layout/Landing.tsx` | 65 | jsx | {/* The version of the build: v{major.minor.patch} • {short hash}. */} | the code |
| `src/components/layout/MobileNav.tsx` | 24 | jsx | {/* Who is signed in and the way out. The sidebar is hidden on a phone. */} | the code |
| `src/components/layout/SessionMenu.tsx` | 8 | jsdoc |  | the code |
| `src/components/layout/SessionMenu.tsx` | 34 | jsdoc |  | the code |
| `src/components/layout/SessionMenu.tsx` | 92 | line | The cookie is gone: the start page shows the sign-in button again. | the code |
| `src/components/layout/SessionMenu.tsx` | 96 | jsdoc |  | the code |
| `src/components/layout/SessionMenu.tsx` | 173 | line | The sidebar of the workspace. | the code |
| `src/components/layout/SessionMenu.tsx` | 190 | line | The workspace needs a session. A signed-out user never reaches this bar: | the code |
| `src/components/layout/SessionMenu.tsx` | 191 | line | the proxy sends them to the start page, where the sign-in button is. | the code |
| `src/components/layout/Sidebar.tsx` | 30 | jsdoc | The menu of the workspace. Fixed order, no folders from the repository. | the code |
| `src/components/layout/Sidebar.tsx` | 76 | jsdoc |  | the code |
| `src/components/layout/Sidebar.tsx` | 131 | line | The reason of a failed push, named next to the state of the branch. | the code |
| `src/components/layout/Sidebar.tsx` | 141 | jsx | {/* Logo — generous top padding, clear hierarchy */} | the code |
| `src/components/layout/Sidebar.tsx` | 186 | jsx | {/* Main nav */} | the code |
| `src/components/layout/Sidebar.tsx` | 199 | jsx | {/* Divider */} | the code |
| `src/components/layout/Sidebar.tsx` | 202 | jsx | {/* The file list and the file explorer show the folders of the repository */} | the code |
| `src/components/layout/Sidebar.tsx` | 219 | jsx | {/* Spacer keeps the settings at the bottom of the bar */} | the code |
| `src/components/layout/Sidebar.tsx` | 222 | jsx | {/* Settings */} | the code |
| `src/components/layout/Sidebar.tsx` | 231 | jsx | {/* Collapse toggle */} | the code |
| `src/components/layout/Sidebar.tsx` | 248 | jsx | {/* Bottom controls */} | the code |
| `src/components/layout/Sidebar.tsx` | 250 | jsx | {/* Who is signed in, and the way out — without the detour over the settings. */} | the code |
| `src/components/layout/Sidebar.tsx` | 263 | jsx | {/* Theme cycle */} | the code |
| `src/components/layout/WorkspaceGuard.tsx` | 13 | jsdoc |  | the code |
| `src/components/layout/WorkspaceGuard.tsx` | 114 | line | A redirect to the landing page is HTML, not a workspace error. | the code |
| `src/components/layout/WorkspaceGuard.tsx` | 155 | line | A sign-in that ended is the one error a new sign-in can fix. | the code |
| `src/components/markdown/MarkdownView.tsx` | 13 | jsdoc |  | the code |
| `src/components/markdown/MarkdownView.tsx` | 24 | jsdoc |  | the code |
| `src/components/markdown/MarkdownView.tsx` | 33 | jsdoc |  | the code |
| `src/components/markdown/MarkdownView.tsx` | 41 | jsdoc |  | the code |
| `src/components/markdown/MarkdownView.tsx` | 63 | jsdoc |  | the code |
| `src/components/markdown/MarkdownView.tsx` | 105 | jsdoc |  | the code |
| `src/components/markdown/MarkdownView.tsx` | 136 | jsdoc |  | the code |
| `src/components/markdown/MarkdownView.tsx` | 147 | jsdoc |  | the code |
| `src/components/markdown/MarkdownView.tsx` | 172 | jsdoc |  | the code |
| `src/components/markdown/MarkdownView.tsx` | 183 | jsdoc |  | the code |
| `src/components/markdown/MarkdownView.tsx` | 195 | jsdoc |  | the code |
| `src/components/markdown/MarkdownView.tsx` | 206 | jsdoc |  | the code |
| `src/components/markdown/MarkdownView.tsx` | 241 | jsdoc |  | the code |
| `src/components/markdown/MarkdownView.tsx` | 265 | line | eslint-disable-next-line @next/next/no-img-element -- the picture comes from the raw ro... | the code |
| `src/components/markdown/MarkdownView.tsx` | 270 | jsdoc |  | the code |
| `src/components/markdown/MarkdownView.tsx` | 288 | jsdoc |  | the code |
| `src/components/markdown/MarkdownView.tsx` | 313 | jsdoc |  | the code |
| `src/components/markdown/MarkdownView.tsx` | 336 | jsdoc | The path of the document in the repository — the relative link of a picture is resolved... | the code |
| `src/components/projects/HorizonList.tsx` | 25 | jsdoc | A ticket that belongs to a horizon. | the code |
| `src/components/projects/HorizonList.tsx` | 33 | jsdoc | A horizon: a named group of tickets that crosses the boards. | the code |
| `src/components/projects/HorizonList.tsx` | 46 | jsdoc |  | the code |
| `src/components/projects/HorizonList.tsx` | 69 | jsdoc | The horizon is renamed. | the code |
| `src/components/projects/HorizonList.tsx` | 71 | jsdoc | The horizon is removed. | the code |
| `src/components/projects/HorizonList.tsx` | 75 | jsdoc |  | the code |
| `src/components/projects/HorizonList.tsx` | 104 | jsx | {/* The name of the horizon and the handle that starts the drag. */} | the code |
| `src/components/projects/HorizonList.tsx` | 126 | jsx | {/* The lanes of the board: the tickets of the horizon, grouped by phase. */} | the code |
| `src/components/projects/HorizonList.tsx` | 158 | jsx | {/* The buttons of the row. */} | the code |
| `src/components/projects/HorizonList.tsx` | 183 | jsdoc |  | the code |
| `src/components/projects/HorizonList.tsx` | 205 | jsdoc | Read the list of the horizons again. | the code |
| `src/components/projects/HorizonList.tsx` | 230 | jsdoc | Write into the registry of the horizons and read the list again. | the code |
| `src/components/projects/HorizonList.tsx` | 295 | jsdoc |  | the code |
| `src/components/projects/HorizonList.tsx` | 311 | line | The list without the row that is moved. | the code |
| `src/components/projects/ProjectCard.tsx` | 10 | jsdoc | The boards of the workspace. | the code |
| `src/components/projects/ProjectCard.tsx` | 18 | jsdoc | The order of the project on the overview, null when it has none. | the code |
| `src/components/projects/ProjectCard.tsx` | 24 | jsdoc | The colours of a type chip. | the code |
| `src/components/projects/ProjectCard.tsx` | 32 | jsdoc | The board that is open right now. | the code |
| `src/components/projects/ProjectCard.tsx` | 34 | jsdoc | The board was picked. | the code |
| `src/components/projects/ProjectCard.tsx` | 38 | jsdoc |  | the code |
| `src/components/projects/ProjectCard.tsx` | 61 | line | The type is a label; a value longer than three characters is trimmed. | the code |
| `src/components/projects/ProjectCard.tsx` | 78 | jsx | {/* Header */} | the code |
| `src/components/projects/ProjectCard.tsx` | 80 | jsx | {/* The handle starts the drag of the card. */} | the code |
| `src/components/projects/ProjectCard.tsx` | 103 | jsx | {/* Stack icon badge */} | the code |
| `src/components/projects/ProjectCard.tsx` | 124 | jsx | {/* The right column: the type chip, and below it the edit button */} | the code |
| `src/components/projects/ProjectCard.tsx` | 146 | jsx | {/* The repository of a dev project, above the ticket count */} | the code |
| `src/components/projects/ProjectCard.tsx` | 157 | jsx | {/* Stats */} | the code |
| `src/components/projects/ProjectCard.tsx` | 183 | jsx | {/* Footer */} | the code |
| `src/components/projects/ProjectCard.tsx` | 185 | jsx | {/* The pills are a word cloud: they wrap, every row fills the width, | the code |
| `src/components/ui/AutoSaveIndicator.tsx` | 114 | line | Hook for managing auto-save state | the code |
| `src/components/ui/Button.tsx` | 32 | line | Variant styles use inline style for theme-aware values where needed. | the code |
| `src/components/ui/Button.tsx` | 33 | line | The hover lives in the class list: an inline style cannot carry a `:hover`. | the code |
| `src/components/ui/Button.tsx` | 34 | line | `enabled:` keeps the hover away from a button that does not act. | the code |
| `src/components/ui/Dialog.tsx` | 15 | jsdoc |  | the code |
| `src/components/ui/Dialog.tsx` | 27 | line | The body is not there while the page is rendered on the server, the dialog is | the code |
| `src/components/ui/Dialog.tsx` | 28 | line | closed there anyway and opens in the browser. | the code |
| `src/components/ui/Dialog.tsx` | 44 | line | The app scrolls in the main element, not in the body. The list behind the dialog | the code |
| `src/components/ui/Dialog.tsx` | 45 | line | would keep scrolling with the wheel over the dialog, so it is locked as well. | the code |
| `src/components/ui/Dialog.tsx` | 46 | line | The width of the scrollbar is given to the padding, the content does not jump. | the code |
| `src/components/ui/Dialog.tsx` | 80 | jsx | {/* Backdrop */} | the code |
| `src/components/ui/Dialog.tsx` | 86 | jsx | {/* Content */} | the code |
| `src/components/ui/Dialog.tsx` | 102 | jsx | {/* Header */} | the code |
| `src/components/ui/Dialog.tsx` | 123 | jsx | {/* Body */} | the code |
| `src/components/ui/ErrorPopup.tsx` | 49 | line | Hook for managing error state | the code |
| `src/instrumentation.ts` | 39 | line | loadConfig throws on a missing required variable, so a misconfigured | SPEC.md §2.2 |
| `src/instrumentation.ts` | 40 | line | deployment fails here at boot instead of serving errors per request. | SPEC.md §2.2 |
| `src/lib/auth/cleanup.ts` | 11 | jsdoc |  | the code |
| `src/lib/auth/cleanup.ts` | 18 | jsdoc | The part of the store the cleanup needs. | the code |
| `src/lib/auth/cleanup.ts` | 20 | jsdoc | All the local auth data of a login is deleted. | the code |
| `src/lib/auth/cleanup.ts` | 24 | jsdoc | The part of the store the logout needs. | the code |
| `src/lib/auth/cleanup.ts` | 26 | jsdoc | The connection record of a login. | the code |
| `src/lib/auth/cleanup.ts` | 30 | jsdoc |  | the code |
| `src/lib/auth/cleanup.ts` | 42 | line | A login that is not a valid name never becomes a path segment. | the code |
| `src/lib/auth/cleanup.ts` | 48 | line | The checkout of the login, and the copies a reconnect left behind. | the code |
| `src/lib/auth/cleanup.ts` | 68 | jsdoc |  | the code |
| `src/lib/auth/cleanup.ts` | 78 | jsdoc |  | the code |
| `src/lib/auth/github-token.ts` | 1 | jsdoc |  | the code |
| `src/lib/auth/github-token.ts` | 13 | jsdoc | The token that fetches a new access token, empty when GitHub issued none. | the code |
| `src/lib/auth/github-token.ts` | 15 | jsdoc | Seconds until the access token expires, zero when GitHub says nothing. | the code |
| `src/lib/auth/github-token.ts` | 23 | jsdoc | Read the token out of the response of the token endpoint. | the code |
| `src/lib/auth/github-token.ts` | 37 | jsdoc | Ask GitHub for a token. The body holds the grant, the secret stays on the server. | the code |
| `src/lib/auth/github-token.ts` | 53 | jsdoc | Exchange an authorization code for a token. | the code |
| `src/lib/auth/github-token.ts` | 74 | jsdoc | Exchange a refresh token for a fresh access token. | the code |
| `src/lib/auth/github-token.ts` | 98 | jsdoc | The ISO date when a token with this lifetime runs out. | the code |
| `src/lib/auth/github-token.ts` | 104 | jsdoc |  | the code |
| `src/lib/auth/github-token.ts` | 119 | jsdoc |  | the code |
| `src/lib/auth/github-token.ts` | 137 | jsdoc | What the user reads when the sign-in is gone. | the code |
| `src/lib/auth/github.ts` | 10 | jsdoc | The refresh token of GitHub, empty when GitHub issued none. | the code |
| `src/lib/auth/github.ts` | 12 | jsdoc | Seconds until the token runs out, zero when GitHub says nothing. | the code |
| `src/lib/auth/github.ts` | 18 | jsdoc | The session lives one work day. | the code |
| `src/lib/auth/github.ts` | 37 | jsdoc |  | the code |
| `src/lib/auth/github.ts` | 128 | line | GitHub only sends these when the OAuth app hands out expiring tokens. | the code |
| `src/lib/auth/resolve.ts` | 6 | jsdoc | The token of a login, with what is needed to refresh it. | the code |
| `src/lib/auth/resolve.ts` | 8 | jsdoc | The token in use. | the code |
| `src/lib/auth/resolve.ts` | 10 | jsdoc | ISO date when the token runs out, empty when it does not expire. | the code |
| `src/lib/auth/resolve.ts` | 12 | jsdoc | The refresh token of GitHub, empty when there is none. | the code |
| `src/lib/auth/resolve.ts` | 17 | jsdoc | The token to use for the remote operation. | the code |
| `src/lib/auth/resolve.ts` | 19 | jsdoc | The token was replaced by a fresh one. | the code |
| `src/lib/auth/resolve.ts` | 21 | jsdoc | The sign-in is gone and cannot be refreshed: the user has to sign in again. | the code |
| `src/lib/auth/resolve.ts` | 23 | jsdoc | ISO date when the token in use runs out, empty when it does not expire. | the code |
| `src/lib/auth/resolve.ts` | 28 | jsdoc | The current time in milliseconds. | the code |
| `src/lib/auth/resolve.ts` | 30 | jsdoc | The fetch used for the token endpoint. | the code |
| `src/lib/auth/resolve.ts` | 32 | jsdoc | The store that keeps the new token. | the code |
| `src/lib/auth/resolve.ts` | 34 | jsdoc | The client id of the OAuth app, read from the config when it is not given. | the code |
| `src/lib/auth/resolve.ts` | 36 | jsdoc | The client secret of the OAuth app, read from the config when it is not given. | the code |
| `src/lib/auth/resolve.ts` | 48 | jsdoc |  | the code |
| `src/lib/auth/resolve.ts` | 64 | jsdoc |  | the code |
| `src/lib/auth/resolve.ts` | 95 | line | The new token works for this operation, the store only keeps it for the next one. | the code |
| `src/lib/auth/resolve.ts` | 102 | jsdoc |  | the code |
| `src/lib/auth/secret.ts` | 5 | jsdoc | A token on disk: the ciphertext, the iv and the tag of AES-256-GCM. | the code |
| `src/lib/auth/secret.ts` | 49 | jsdoc |  | the code |
| `src/lib/auth/session-request.ts` | 10 | jsdoc | Why a request has no user. | the code |
| `src/lib/auth/session-request.ts` | 13 | jsdoc | The part of the store a session lookup needs. | the code |
| `src/lib/auth/session-request.ts` | 15 | jsdoc | The user of a session, null when the session is over. | the code |
| `src/lib/auth/session-request.ts` | 17 | jsdoc | The state of a session: it ran out, or a newer sign-in replaced it. | the code |
| `src/lib/auth/session-request.ts` | 19 | jsdoc | A session is dropped. | the code |
| `src/lib/auth/session-request.ts` | 21 | jsdoc | All the local auth data of a login is deleted. | the code |
| `src/lib/auth/session-request.ts` | 27 | jsdoc | Set when the request has no user. | the code |
| `src/lib/auth/session-request.ts` | 31 | jsdoc |  | the code |
| `src/lib/auth/session-request.ts` | 63 | jsdoc |  | the code |
| `src/lib/auth/session-store.ts` | 31 | jsdoc | ISO date when the GitHub token runs out, empty when it does not expire. | SPEC.md §3.3 |
| `src/lib/auth/session-store.ts` | 33 | jsdoc | The refresh token of GitHub, empty when GitHub issued none. | SPEC.md §3.3 |
| `src/lib/auth/session-store.ts` | 37 | jsdoc | What a new token brings with it. | SPEC.md §3.3 |
| `src/lib/auth/session-store.ts` | 39 | jsdoc | ISO date when the token runs out. `null` clears the known expiry. | SPEC.md §3.3 |
| `src/lib/auth/session-store.ts` | 41 | jsdoc | The refresh token. `null` or an empty string clears it. | SPEC.md §3.3 |
| `src/lib/auth/session-store.ts` | 43 | jsdoc | The id of the sign-in this token belongs to. `null` keeps the current one. | SPEC.md §3.3 |
| `src/lib/auth/session-store.ts` | 50 | jsdoc | The id of the sign-in the session belongs to. | SPEC.md §3.3 |
| `src/lib/auth/session-store.ts` | 54 | jsdoc | The state of a session, for the cleanup of the local auth data. | SPEC.md §3.3 |
| `src/lib/auth/session-store.ts` | 56 | jsdoc | The login the session belongs to. | SPEC.md §3.3 |
| `src/lib/auth/session-store.ts` | 58 | jsdoc | The session ran out. | SPEC.md §3.3 |
| `src/lib/auth/session-store.ts` | 60 | jsdoc | A newer sign-in replaced the one the session belongs to. | SPEC.md §3.3 |
| `src/lib/auth/session-store.ts` | 68 | jsdoc | The state of a stored sign-in state. | SPEC.md §3.3 |
| `src/lib/auth/session-store.ts` | 71 | jsdoc |  | SPEC.md §3.3 |
| `src/lib/auth/session-store.ts` | 93 | jsdoc | The migration of the older store runs once per state directory. | SPEC.md §3.3 |
| `src/lib/auth/session-store.ts` | 179 | jsdoc | The id of a sign-in: a new sign-in gets a new one, a refresh keeps it. | SPEC.md §3.3 |
| `src/lib/auth/session-store.ts` | 184 | jsdoc | The layout of the store before it was moved into the directories of the logins. | SPEC.md §3.3 |
| `src/lib/auth/session-store.ts` | 194 | jsdoc | The token used to live in the connection record. | SPEC.md §3.3 |
| `src/lib/auth/session-store.ts` | 251 | line | The token used to live in the connection record. It moves into its own field, so a | SPEC.md §3.3 |
| `src/lib/auth/session-store.ts` | 252 | line | repository can be disconnected without losing the sign-in. | SPEC.md §3.3 |
| `src/lib/auth/session-store.ts` | 275 | jsdoc |  | SPEC.md §3.3 |
| `src/lib/auth/session-store.ts` | 288 | jsdoc | The store of one login. | SPEC.md §3.3 |
| `src/lib/auth/session-store.ts` | 344 | jsdoc |  | SPEC.md §3.3 |
| `src/lib/auth/session-store.ts` | 360 | jsdoc | Forget a sign-in state: the attempt behind it is given up. | SPEC.md §3.3 |
| `src/lib/auth/session-store.ts` | 379 | line | A new sign-in ends the sessions of the earlier ones. | SPEC.md §3.3 |
| `src/lib/auth/session-store.ts` | 410 | line | A newer sign-in replaced the one this session belongs to. | SPEC.md §3.3 |
| `src/lib/auth/session-store.ts` | 422 | jsdoc |  | SPEC.md §3.3 |
| `src/lib/auth/session-store.ts` | 457 | jsdoc | Every session of a login is gone: the logout works everywhere. | SPEC.md §3.3 |
| `src/lib/auth/session-store.ts` | 472 | jsdoc |  | SPEC.md §3.3 |
| `src/lib/auth/session-store.ts` | 499 | line | The id of the sign-in belongs to the token, a new repository does not change it. | SPEC.md §3.3 |
| `src/lib/auth/session-store.ts` | 517 | jsdoc |  | SPEC.md §3.3 |
| `src/lib/auth/session-store.ts` | 569 | jsdoc |  | SPEC.md §3.3 |
| `src/lib/auth/session-store.ts` | 598 | line | The path of the clone comes from the login and the state directory, never | SPEC.md §3.3 |
| `src/lib/auth/session-store.ts` | 599 | line | from a file that can be edited. | SPEC.md §3.3 |
| `src/lib/auth/session-store.ts` | 609 | jsdoc | The id of the sign-in the token of a login belongs to. | SPEC.md §3.3 |
| `src/lib/auth/session-store.ts` | 652 | jsdoc |  | SPEC.md §3.3 |
| `src/lib/auth/session-store.ts` | 726 | line | The store of the app keeps the index of the logins, the sessions and the states. | SPEC.md §3.3 |
| `src/lib/auth/session-store.ts` | 736 | jsdoc |  | SPEC.md §3.3 |
| `src/lib/auth/session-store.ts` | 762 | line | A refresh token that cannot be read is dropped, the sign-in still works. | SPEC.md §3.3 |
| `src/lib/auth/session-store.ts` | 772 | jsdoc | The key of the older store: it decrypts every token of every login. | SPEC.md §3.3 |
| `src/lib/auth/signin.ts` | 1 | jsdoc |  | the code |
| `src/lib/auth/signin.ts` | 11 | jsdoc | The headers of an answer that needs a new sign-in. | the code |
| `src/lib/auth/signin.ts` | 16 | jsdoc | The answer asks for a new sign-in. | the code |
| `src/lib/auth/token-check.ts` | 1 | jsdoc |  | the code |
| `src/lib/auth/token-check.ts` | 9 | jsdoc | Why a token is not usable any more. | the code |
| `src/lib/auth/token-check.ts` | 14 | jsdoc | Set when the token is not usable. | the code |
| `src/lib/auth/token-check.ts` | 16 | jsdoc | What the user is told. | the code |
| `src/lib/auth/token-check.ts` | 18 | jsdoc |  | the code |
| `src/lib/auth/token-check.ts` | 28 | jsdoc | The current time in milliseconds. | the code |
| `src/lib/auth/token-check.ts` | 30 | jsdoc | ISO date when the token runs out, empty when it does not expire. | the code |
| `src/lib/auth/token-check.ts` | 32 | jsdoc | The fetch used for GitHub. | the code |
| `src/lib/auth/token-check.ts` | 34 | jsdoc | How long a result is kept, in milliseconds. | the code |
| `src/lib/auth/token-check.ts` | 38 | jsdoc | How long the result of a check is kept. | the code |
| `src/lib/auth/token-check.ts` | 49 | jsdoc | The message of a refusal that proves nothing. | the code |
| `src/lib/auth/token-check.ts` | 59 | jsdoc | The check of the token, replaceable for the tests. | the code |
| `src/lib/auth/token-check.ts` | 62 | jsdoc |  | the code |
| `src/lib/auth/token-check.ts` | 83 | line | A 403 proves nothing: it can be a rate limit or a restriction. The request is | the code |
| `src/lib/auth/token-check.ts` | 84 | line | rejected, the local data stays. | the code |
| `src/lib/auth/token-check.ts` | 90 | line | GitHub cannot be reached: the token is not proven wrong, so the request goes on. | the code |
| `src/lib/auth/token-check.ts` | 97 | jsdoc | A different check, used by the tests. | the code |
| `src/lib/auth/token-check.ts` | 102 | jsdoc | The cache is empty — the next check asks GitHub again. | the code |
| `src/lib/auth/token-check.ts` | 107 | jsdoc |  | the code |
| `src/lib/auth/token-check.ts` | 135 | line | A token that GitHub rejected stays rejected, a token that GitHub accepted keeps | the code |
| `src/lib/auth/token-check.ts` | 136 | line | its result for the same time. | the code |
| `src/lib/auth/user-store.ts` | 10 | jsdoc | The mode of a directory that holds private data. | the code |
| `src/lib/auth/user-store.ts` | 12 | jsdoc | The mode of a file that holds private data. | the code |
| `src/lib/auth/user-store.ts` | 18 | jsdoc | The repository a login is connected to. | the code |
| `src/lib/auth/user-store.ts` | 25 | jsdoc | The GitHub token of a login, with its lifetime and its refresh token. | the code |
| `src/lib/auth/user-store.ts` | 29 | jsdoc | ISO date when the access token runs out. | the code |
| `src/lib/auth/user-store.ts` | 31 | jsdoc | The id of the sign-in this token belongs to. | the code |
| `src/lib/auth/user-store.ts` | 35 | jsdoc | The content of the store of one login. | the code |
| `src/lib/auth/user-store.ts` | 103 | jsdoc |  | the code |
| `src/lib/auth/user-store.ts` | 113 | jsdoc | The store of a login. The login is checked before it becomes a path segment. | the code |
| `src/lib/auth/user-store.ts` | 126 | jsdoc | The directory of the login exists and only the owner of the host reads it. | the code |
| `src/lib/auth/user-store.ts` | 132 | jsdoc | The key of the login: created once, never half written. | the code |
| `src/lib/auth/user-store.ts` | 149 | jsdoc | Write the store of the login: through a temp file, so a crash cannot truncate it. | the code |
| `src/lib/auth/user-store.ts` | 162 | jsdoc | The store and the key of the login are gone: nothing of it can be read any more. | the code |
| `src/lib/auth/user-store.ts` | 166 | line | The askpass script holds no token, but it belongs to the login that is gone. | the code |
| `src/lib/board-width.ts` | 1 | jsdoc |  | the code |
| `src/lib/board-width.ts` | 13 | jsdoc | The route of the board of a project: `/projects/<slug>`. | the code |
| `src/lib/board-width.ts` | 16 | jsdoc |  | the code |
| `src/lib/board.ts` | 1 | jsdoc |  | SPEC.md §1.1 |
| `src/lib/board.ts` | 14 | jsdoc | The folder of the connected repository that holds the data of the app. | SPEC.md §1.1 |
| `src/lib/board.ts` | 17 | jsdoc | The folder of the connected repository that holds the boards. | SPEC.md §1.1 |
| `src/lib/board.ts` | 20 | jsdoc | The folder that holds the research output. | SPEC.md §1.1 |
| `src/lib/board.ts` | 23 | jsdoc | The folder that holds the quick capture. | SPEC.md §1.1 |
| `src/lib/board.ts` | 26 | jsdoc | The folder that holds the skill sources. | SPEC.md §1.1 |
| `src/lib/board.ts` | 29 | jsdoc | The four folders of the workspace, in the order they are created. | SPEC.md §1.1 |
| `src/lib/board.ts` | 32 | jsdoc | The names of the folders of the workspace, without the folder of the app. | SPEC.md §1.1 |
| `src/lib/board.ts` | 35 | jsdoc |  | SPEC.md §1.1 |
| `src/lib/board.ts` | 44 | jsdoc | The file that holds the horizons of the workspace and their order. | SPEC.md §1.1 |
| `src/lib/board.ts` | 47 | jsdoc | The file that holds the state of the leave tracker. | SPEC.md §1.1 |
| `src/lib/board.ts` | 50 | jsdoc | The file of the leave tracker in a workspace of the old layout. | SPEC.md §1.1 |
| `src/lib/board.ts` | 53 | jsdoc | The paths of the app that belong to the app and never to the user's repository. | SPEC.md §1.1 |
| `src/lib/board.ts` | 56 | jsdoc | Whether a path is a file of the app that must stay out of the user's repository. | SPEC.md §1.1 |
| `src/lib/board.ts` | 61 | jsdoc |  | SPEC.md §1.1 |
| `src/lib/docs-write.ts` | 13 | jsdoc |  | the code |
| `src/lib/docs-write.ts` | 22 | jsdoc | The hash of the new content. | the code |
| `src/lib/docs-write.ts` | 24 | jsdoc | The time of the write. | the code |
| `src/lib/docs-write.ts` | 26 | jsdoc | The path of the file, relative to the repository. | the code |
| `src/lib/docs-write.ts` | 28 | jsdoc | Something was written; false when the content was already there. | the code |
| `src/lib/docs-write.ts` | 32 | jsdoc |  | the code |
| `src/lib/docs-write.ts` | 68 | line | A change in the working copy that is not committed yet must not be lost. | the code |
| `src/lib/document-scope.ts` | 1 | jsdoc |  | the code |
| `src/lib/document-scope.ts` | 13 | jsdoc | The folders of the repository that hold the documents of the app. | the code |
| `src/lib/document-scope.ts` | 16 | jsdoc |  | the code |
| `src/lib/done-marker.ts` | 1 | jsdoc |  | the code |
| `src/lib/done-marker.ts` | 15 | jsdoc | A top level `status:` field of a frontmatter block. | the code |
| `src/lib/done-marker.ts` | 18 | jsdoc | A top level `status:` field that says `done`. | the code |
| `src/lib/done-marker.ts` | 22 | jsdoc | The text of the block, without the fences. Null when the file has no block. | the code |
| `src/lib/done-marker.ts` | 24 | jsdoc | The content of the file without the block. | the code |
| `src/lib/done-marker.ts` | 28 | jsdoc |  | the code |
| `src/lib/done-marker.ts` | 48 | jsdoc | Is the file done? The frontmatter says `status: done`. | the code |
| `src/lib/done-marker.ts` | 55 | jsdoc |  | the code |
| `src/lib/done-marker.ts` | 75 | jsdoc |  | the code |
| `src/lib/explorer-path.ts` | 1 | jsdoc |  | SPEC.md §9.5 |
| `src/lib/explorer-path.ts` | 21 | jsdoc | Remember the route of the browser the user is in. | SPEC.md §9.5 |
| `src/lib/explorer-path.ts` | 27 | line | A browser without a session storage keeps no route, the fallback is used. | SPEC.md §9.5 |
| `src/lib/explorer-path.ts` | 31 | jsdoc |  | SPEC.md §9.5 |
| `src/lib/explorer-path.ts` | 41 | line | A browser without a session storage keeps no route, the fallback is used. | SPEC.md §9.5 |
| `src/lib/file-size.ts` | 1 | jsdoc | Maximum file size for reads and writes, measured in UTF-8 bytes. | the code |
| `src/lib/file-tree.ts` | 1 | jsdoc |  | the code |
| `src/lib/file-tree.ts` | 13 | jsdoc | The last change of a file, as an ISO date. Only files carry it. | the code |
| `src/lib/file-tree.ts` | 15 | jsdoc | The file is done: its frontmatter says `status: done`. Only files carry it. | the code |
| `src/lib/file-tree.ts` | 28 | jsdoc | Names that never show up in the explorer. | the code |
| `src/lib/file-tree.ts` | 56 | jsdoc |  | the code |
| `src/lib/file-tree.ts` | 69 | jsdoc |  | the code |
| `src/lib/file-tree.ts` | 93 | jsdoc |  | the code |
| `src/lib/file-tree.ts` | 102 | jsdoc | Create the folder chain of a path and return its deepest folder. | the code |
| `src/lib/file-tree.ts` | 147 | jsdoc |  | the code |
| `src/lib/file-tree.ts` | 174 | jsdoc | The last change of the file, as an ISO date. | the code |
| `src/lib/file-tree.ts` | 176 | jsdoc | The file is done: its frontmatter says `status: done`. | the code |
| `src/lib/file-tree.ts` | 180 | jsdoc |  | the code |
| `src/lib/file-tree.ts` | 208 | jsdoc |  | the code |
| `src/lib/file-tree.ts` | 223 | jsdoc | Count the files and folders of a tree. | the code |
| `src/lib/format-date.ts` | 1 | jsdoc |  | the code |
| `src/lib/format-date.ts` | 11 | jsdoc | The placeholder for a timestamp that is missing or not readable. | the code |
| `src/lib/format-date.ts` | 16 | jsdoc |  | the code |
| `src/lib/frontmatter-values.ts` | 1 | jsdoc |  | the code |
| `src/lib/frontmatter-values.ts` | 23 | jsdoc | How the value of a field is shown. | the code |
| `src/lib/frontmatter-values.ts` | 26 | jsdoc | One piece of a value that carries links. | the code |
| `src/lib/frontmatter-values.ts` | 28 | jsdoc | A link, a ticket reference or plain text. | the code |
| `src/lib/frontmatter-values.ts` | 30 | jsdoc | The text of the piece. | the code |
| `src/lib/frontmatter-values.ts` | 32 | jsdoc | The target of the link. Absent for text and for a ticket reference. | the code |
| `src/lib/frontmatter-values.ts` | 34 | jsdoc | The link leaves the app and opens in a new tab. | the code |
| `src/lib/frontmatter-values.ts` | 38 | jsdoc | The value of a field, read for the view. | the code |
| `src/lib/frontmatter-values.ts` | 41 | jsdoc | The value as it is shown when the field is plain. | the code |
| `src/lib/frontmatter-values.ts` | 43 | jsdoc | The date of the field, `2026-01-24` or `2026-01-24 10:22:03`. | the code |
| `src/lib/frontmatter-values.ts` | 45 | jsdoc | The tags of the field, without the `#`. | the code |
| `src/lib/frontmatter-values.ts` | 47 | jsdoc | The pieces of a field that carries links. | the code |
| `src/lib/frontmatter-values.ts` | 51 | jsdoc | A date, with or without a time. The parts are read, never converted. | the code |
| `src/lib/frontmatter-values.ts` | 54 | jsdoc | A ticket reference: an acronym of the project and the number of the ticket. | the code |
| `src/lib/frontmatter-values.ts` | 57 | jsdoc | A URL of the web. | the code |
| `src/lib/frontmatter-values.ts` | 60 | jsdoc | The keys that carry tags. | the code |
| `src/lib/frontmatter-values.ts` | 63 | jsdoc |  | the code |
| `src/lib/frontmatter-values.ts` | 80 | jsdoc |  | the code |
| `src/lib/frontmatter-values.ts` | 99 | jsdoc |  | the code |
| `src/lib/frontmatter-values.ts` | 120 | line | A field that is not named `tags` only carries tags when the value says so with `#`. | the code |
| `src/lib/frontmatter-values.ts` | 129 | jsdoc |  | the code |
| `src/lib/frontmatter-values.ts` | 141 | jsdoc |  | the code |
| `src/lib/frontmatter-values.ts` | 189 | jsdoc |  | the code |
| `src/lib/frontmatter.ts` | 3 | jsdoc |  | the code |
| `src/lib/frontmatter.ts` | 11 | jsdoc | One field of a frontmatter block. | the code |
| `src/lib/frontmatter.ts` | 18 | jsdoc | The fields of the block. Null when the file carries no frontmatter at all. | the code |
| `src/lib/frontmatter.ts` | 20 | jsdoc | The content of the file without the frontmatter block. | the code |
| `src/lib/frontmatter.ts` | 22 | jsdoc | The raw block, when it could not be read as a list of fields. | the code |
| `src/lib/frontmatter.ts` | 24 | jsdoc | Why the block could not be read. | the code |
| `src/lib/frontmatter.ts` | 31 | jsdoc | The block of the frontmatter of a file, as lines. | the code |
| `src/lib/frontmatter.ts` | 33 | jsdoc | The whole file up to the end of the opening fence. | the code |
| `src/lib/frontmatter.ts` | 35 | jsdoc | The lines of the block. | the code |
| `src/lib/frontmatter.ts` | 37 | jsdoc | The closing fence and everything behind it. | the code |
| `src/lib/frontmatter.ts` | 41 | jsdoc |  | the code |
| `src/lib/frontmatter.ts` | 63 | jsdoc |  | the code |
| `src/lib/frontmatter.ts` | 78 | line | The file opens with a rule, not with a frontmatter block. | the code |
| `src/lib/frontmatter.ts` | 94 | line | An empty block holds no fields. | the code |
| `src/lib/frontmatter.ts` | 106 | jsdoc |  | the code |
| `src/lib/frontmatter.ts` | 135 | jsdoc | The block of a frontmatter as a YAML document, null when it cannot be read. | the code |
| `src/lib/frontmatter.ts` | 146 | jsdoc |  | the code |
| `src/lib/git/config.ts` | 26 | jsdoc |  | SPEC.md §2.1 |
| `src/lib/git/connect.ts` | 51 | jsdoc | A problem that did not stop the connect, for example work that could not be merged. | SPEC.md §3.4 |
| `src/lib/git/connect.ts` | 65 | jsdoc | The board the app creates when a repository has none. | SPEC.md §3.4 |
| `src/lib/git/connect.ts` | 75 | line | No job runs for this login: nothing was started, or the in-memory map lost the | SPEC.md §3.4 |
| `src/lib/git/connect.ts` | 76 | line | entry — a restart of the server empties it. That is an idle state, not a failed | SPEC.md §3.4 |
| `src/lib/git/connect.ts` | 77 | line | connection. A page that never started a job must not read an error here. | SPEC.md §3.4 |
| `src/lib/git/connect.ts` | 91 | jsdoc | The clone was made again from the remote. | SPEC.md §3.4 |
| `src/lib/git/connect.ts` | 93 | jsdoc | A problem that did not stop the connect. | SPEC.md §3.4 |
| `src/lib/git/connect.ts` | 98 | jsdoc | Remove the copies of earlier versions that a reconnect left behind. | SPEC.md §3.4 |
| `src/lib/git/connect.ts` | 117 | line | A partial directory has no origin and cannot be resumed. | SPEC.md §3.4 |
| `src/lib/git/connect.ts` | 123 | line | The history has to be complete, a shallow clone cannot tell what the remote holds. | SPEC.md §3.4 |
| `src/lib/git/connect.ts` | 133 | line | The remote moved ahead: it is authoritative, the local copy is stale. The work of | SPEC.md §3.4 |
| `src/lib/git/connect.ts` | 134 | line | the old copy is kept as a patch and put back into the new clone. | SPEC.md §3.4 |
| `src/lib/git/connect.ts` | 166 | line | The clone holds a private repository: only the owner of the host reads it. | SPEC.md §3.4 |
| `src/lib/git/connect.ts` | 172 | jsdoc | The board of a project, with one folder per phase. | SPEC.md §3.4 |
| `src/lib/git/connect.ts` | 182 | jsdoc |  | SPEC.md §3.4 |
| `src/lib/git/connect.ts` | 196 | line | The registry of the horizons: the names and their order. A new workspace | SPEC.md §3.4 |
| `src/lib/git/connect.ts` | 197 | line | starts with the three horizons of the presets. | SPEC.md §3.4 |
| `src/lib/git/connect.ts` | 202 | jsdoc |  | SPEC.md §3.4 |
| `src/lib/git/connect.ts` | 213 | line | The workspace already has its own folder: there is nothing to migrate. | SPEC.md §3.4 |
| `src/lib/git/connect.ts` | 227 | jsdoc |  | SPEC.md §3.4 |
| `src/lib/git/connect.ts` | 240 | jsdoc |  | SPEC.md §3.4 |
| `src/lib/git/connect.ts` | 261 | line | The clone runs with --no-checkout: the files of HEAD are not on the disk. | SPEC.md §3.4 |
| `src/lib/git/connect.ts` | 291 | line | The login becomes a path segment: it is checked before it is used as one. | SPEC.md §3.4 |
| `src/lib/git/connect.ts` | 324 | line | The clone runs with --no-checkout, so the working tree is empty until HEAD is | SPEC.md §3.4 |
| `src/lib/git/connect.ts` | 325 | line | checked out. Without this the files of a connected project never reach the disk. | SPEC.md §3.4 |
| `src/lib/git/connect.ts` | 326 | line | An existing clone is left alone, its working tree may hold work that is not committed. | SPEC.md §3.4 |
| `src/lib/git/connect.ts` | 341 | line | An empty repository: the app needs somewhere to work. | SPEC.md §3.4 |
| `src/lib/git/connect.ts` | 345 | line | A workspace of the old layout moves into the folder of the app. | SPEC.md §3.4 |
| `src/lib/git/connect.ts` | 349 | line | The repository has content but no board: it gets the default one. | SPEC.md §3.4 |
| `src/lib/git/project-source.ts` | 9 | jsdoc |  | the code |
| `src/lib/git/project-source.ts` | 18 | jsdoc | The slug of the project — the name of its folder. | the code |
| `src/lib/git/project-source.ts` | 20 | jsdoc | The metadata out of the `project.md` of the project. | the code |
| `src/lib/git/project-source.ts` | 22 | jsdoc | The content of the `project.md` in HEAD, null when the project has none. | the code |
| `src/lib/git/project-source.ts` | 26 | jsdoc | The names of the folders under `projects/`, without the folder of the sessions. | the code |
| `src/lib/git/project-source.ts` | 32 | jsdoc |  | the code |
| `src/lib/git/project-source.ts` | 47 | jsdoc |  | the code |
| `src/lib/git/project-source.ts` | 61 | jsdoc | The projects of the workspace with their metadata. | the code |
| `src/lib/git/publish.ts` | 18 | jsdoc | What a publish did. | SPEC.md §2.5 |
| `src/lib/git/publish.ts` | 23 | jsdoc | The files the remote and the app could not agree on. | SPEC.md §2.5 |
| `src/lib/git/publish.ts` | 28 | jsdoc | The workspace of a signed-in user, with everything the publish needs. | SPEC.md §2.5 |
| `src/lib/git/publish.ts` | 30 | jsdoc | The clone of the repository, with the credentials for the remote. | SPEC.md §2.5 |
| `src/lib/git/publish.ts` | 32 | jsdoc | The branch of the remote. | SPEC.md §2.5 |
| `src/lib/git/publish.ts` | 34 | jsdoc | The token for the remote, empty when the app works without GitHub. | SPEC.md §2.5 |
| `src/lib/git/publish.ts` | 36 | jsdoc | The login of the owner, for the status line. | SPEC.md §2.5 |
| `src/lib/git/publish.ts` | 38 | jsdoc | The state directory of the app. | SPEC.md §2.5 |
| `src/lib/git/publish.ts` | 40 | jsdoc | ISO date when the GitHub token runs out, empty when it does not expire. | SPEC.md §2.5 |
| `src/lib/git/publish.ts` | 42 | jsdoc | The refresh token of GitHub, empty when there is none. | SPEC.md §2.5 |
| `src/lib/git/publish.ts` | 50 | jsdoc |  | SPEC.md §2.5 |
| `src/lib/git/publish.ts` | 67 | line | The remote moved ahead: integrate it and push once more. | SPEC.md §2.5 |
| `src/lib/git/publish.ts` | 82 | jsdoc |  | SPEC.md §2.5 |
| `src/lib/git/publish.ts` | 87 | jsdoc | The clone of the workspace. | SPEC.md §2.5 |
| `src/lib/git/publish.ts` | 89 | jsdoc | The branch of the remote. | SPEC.md §2.5 |
| `src/lib/git/publish.ts` | 91 | jsdoc | The login of the owner, for the status line. | SPEC.md §2.5 |
| `src/lib/git/publish.ts` | 93 | jsdoc | The state directory of the app, it holds the credentials of the remote. | SPEC.md §2.5 |
| `src/lib/git/publish.ts` | 95 | jsdoc | Recreates the clone from the remote. | SPEC.md §2.5 |
| `src/lib/git/publish.ts` | 97 | jsdoc |  | SPEC.md §2.5 |
| `src/lib/git/publish.ts` | 104 | jsdoc |  | SPEC.md §2.5 |
| `src/lib/git/publish.ts` | 113 | jsdoc |  | SPEC.md §2.5 |
| `src/lib/git/publish.ts` | 127 | line | The token expired while the session was open: refresh it and push once more. | SPEC.md §2.5 |
| `src/lib/git/publish.ts` | 179 | jsdoc |  | SPEC.md §2.5 |
| `src/lib/git/publish.ts` | 190 | line | The commit belongs on the default branch and on top of the remote. | SPEC.md §2.5 |
| `src/lib/git/publish.ts` | 214 | line | The local work is what caused the conflict, it is dropped with the clone. | SPEC.md §2.5 |
| `src/lib/git/queue.ts` | 3 | jsdoc |  | the code |
| `src/lib/git/reconnect.ts` | 7 | jsdoc | What a reconnect does with a local clone that already exists. | the code |
| `src/lib/git/reconnect.ts` | 11 | jsdoc | The commit of the local clone, null when the clone has no commit yet. | the code |
| `src/lib/git/reconnect.ts` | 13 | jsdoc | The commit of the remote branch, null when the branch does not exist. | the code |
| `src/lib/git/reconnect.ts` | 15 | jsdoc | Whether the remote branch holds commits the local clone does not have. | the code |
| `src/lib/git/reconnect.ts` | 19 | jsdoc |  | the code |
| `src/lib/git/reconnect.ts` | 30 | jsdoc | The commit a ref points at, null when the ref does not exist. | the code |
| `src/lib/git/reconnect.ts` | 36 | jsdoc |  | the code |
| `src/lib/git/reconnect.ts` | 45 | jsdoc | Fetch the full history of a branch, so the ancestry of the clone is known. | the code |
| `src/lib/git/reconnect.ts` | 53 | jsdoc | The directory that holds the patch and the untracked files. | the code |
| `src/lib/git/reconnect.ts` | 55 | jsdoc | The patch file inside the directory. | the code |
| `src/lib/git/reconnect.ts` | 57 | jsdoc | The paths that git did not track. | the code |
| `src/lib/git/reconnect.ts` | 61 | jsdoc |  | the code |
| `src/lib/git/reconnect.ts` | 100 | jsdoc |  | the code |
| `src/lib/git/repo.ts` | 28 | jsdoc | The mode of the askpass script: only the owner of the host runs it. | SPEC.md §2.6 |
| `src/lib/git/repo.ts` | 30 | jsdoc | The mode of a directory that holds private data. | SPEC.md §2.6 |
| `src/lib/git/repo.ts` | 35 | jsdoc | The environment of the git process. | SPEC.md §2.6 |
| `src/lib/git/repo.ts` | 39 | jsdoc |  | SPEC.md §2.6 |
| `src/lib/git/repo.ts` | 55 | jsdoc |  | SPEC.md §2.6 |
| `src/lib/git/repo.ts` | 70 | jsdoc |  | SPEC.md §2.6 |
| `src/lib/git/repo.ts` | 97 | jsdoc |  | SPEC.md §2.6 |
| `src/lib/git/repo.ts` | 115 | line | The temp file is gone already. | SPEC.md §2.6 |
| `src/lib/git/repo.ts` | 145 | jsdoc |  | SPEC.md §2.6 |
| `src/lib/git/repo.ts` | 175 | line | The clone holds a private repository: only the owner of the host reads it. | SPEC.md §2.6 |
| `src/lib/git/repo.ts` | 228 | jsdoc |  | SPEC.md §2.6 |
| `src/lib/git/repo.ts` | 244 | jsdoc |  | SPEC.md §2.6 |
| `src/lib/git/repo.ts` | 250 | jsdoc |  | SPEC.md §2.6 |
| `src/lib/git/repo.ts` | 296 | jsdoc |  | SPEC.md §2.6 |
| `src/lib/git/repo.ts` | 314 | line | The bytes are read as they are: the content of a blob can be binary. | SPEC.md §2.6 |
| `src/lib/git/repo.ts` | 321 | jsdoc |  | SPEC.md §2.6 |
| `src/lib/git/repo.ts` | 334 | line | The answer of every blob: "<oid> <type> <size>\n<content>\n" | SPEC.md §2.6 |
| `src/lib/git/repo.ts` | 347 | jsdoc |  | SPEC.md §2.6 |
| `src/lib/git/repo.ts` | 363 | jsdoc |  | SPEC.md §2.6 |
| `src/lib/git/repo.ts` | 381 | jsdoc | The time of the last commit of the repository. | SPEC.md §2.6 |
| `src/lib/git/repo.ts` | 386 | jsdoc |  | SPEC.md §2.6 |
| `src/lib/git/repo.ts` | 414 | jsdoc | The dates of the history of a repository, with the commit they were read at. | SPEC.md §2.6 |
| `src/lib/git/repo.ts` | 420 | jsdoc | The history of every repository that was read, by the directory of the clone. | SPEC.md §2.6 |
| `src/lib/git/repo.ts` | 423 | jsdoc |  | SPEC.md §2.6 |
| `src/lib/git/repo.ts` | 437 | line | The commits that came after the last read are the newest ones, so they | SPEC.md §2.6 |
| `src/lib/git/repo.ts` | 438 | line | win over the date that is already in the map. | SPEC.md §2.6 |
| `src/lib/git/repo.ts` | 449 | jsdoc |  | SPEC.md §2.6 |
| `src/lib/git/repo.ts` | 479 | jsdoc |  | SPEC.md §2.6 |
| `src/lib/git/repo.ts` | 493 | jsdoc | Whether the first commit is an ancestor of the second one. | SPEC.md §2.6 |
| `src/lib/git/repo.ts` | 503 | jsdoc | Whether a path holds anything in HEAD. | SPEC.md §2.6 |
| `src/lib/git/repo.ts` | 510 | jsdoc |  | SPEC.md §2.6 |
| `src/lib/git/repo.ts` | 555 | jsdoc |  | SPEC.md §2.6 |
| `src/lib/git/repo.ts` | 592 | jsdoc | What went wrong, when something did. | SPEC.md §2.6 |
| `src/lib/git/repo.ts` | 596 | jsdoc |  | SPEC.md §2.6 |
| `src/lib/git/repo.ts` | 629 | line | A shallow clone cannot fast-forward: the history it needs is not on the disk yet. | SPEC.md §2.6 |
| `src/lib/git/repo.ts` | 643 | jsdoc | The files the rebase stopped on. | SPEC.md §2.6 |
| `src/lib/git/repo.ts` | 647 | jsdoc |  | SPEC.md §2.6 |
| `src/lib/git/repo.ts` | 676 | jsdoc | Whether a push was rejected because the remote branch moved ahead. | SPEC.md §2.6 |
| `src/lib/git/repo.ts` | 682 | jsdoc |  | SPEC.md §2.6 |
| `src/lib/git/repo.ts` | 699 | jsdoc | The paths that differ from HEAD, untracked files included, the files of the app excluded. | SPEC.md §2.6 |
| `src/lib/git/reset.ts` | 10 | jsdoc | The clone of the workspace. | SPEC.md §2.5 |
| `src/lib/git/reset.ts` | 12 | jsdoc | The branch of the remote. | SPEC.md §2.5 |
| `src/lib/git/reset.ts` | 14 | jsdoc | The token for the remote. | SPEC.md §2.5 |
| `src/lib/git/reset.ts` | 16 | jsdoc | The state directory, the delta of the local work is kept there. | SPEC.md §2.5 |
| `src/lib/git/reset.ts` | 18 | jsdoc | The login of the owner. | SPEC.md §2.5 |
| `src/lib/git/reset.ts` | 20 | jsdoc |  | SPEC.md §2.5 |
| `src/lib/git/reset.ts` | 30 | jsdoc | The local work that did not merge back into the fresh clone. | SPEC.md §2.5 |
| `src/lib/git/reset.ts` | 42 | jsdoc |  | SPEC.md §2.5 |
| `src/lib/git/reset.ts` | 73 | line | The clone runs with --no-checkout, the files of the repository reach the disk here. | SPEC.md §2.5 |
| `src/lib/git/reset.ts` | 81 | line | The patch left the conflicts in the working tree, the clone has to be clean. | SPEC.md §2.5 |
| `src/lib/git/state.ts` | 5 | jsdoc |  | SPEC.md §3.3 |
| `src/lib/git/state.ts` | 19 | jsdoc |  | SPEC.md §3.3 |
| `src/lib/git/state.ts` | 31 | jsdoc |  | SPEC.md §3.3 |
| `src/lib/git/status.ts` | 1 | jsdoc | The state of the sync of one connected repository. | SPEC.md §2.5 |
| `src/lib/git/status.ts` | 7 | jsdoc | `reset` means the clone was recreated from the remote after a conflict. | SPEC.md §2.5 |
| `src/lib/git/status.ts` | 9 | jsdoc | What happened, in words. | SPEC.md §2.5 |
| `src/lib/git/status.ts` | 11 | jsdoc | Why the last push failed, in words. | SPEC.md §2.5 |
| `src/lib/git/status.ts` | 26 | jsdoc | The status of a login is gone — the repository was disconnected. | SPEC.md §2.5 |
| `src/lib/git/status.ts` | 31 | jsdoc | The result of a publish, as it is shown in the status line. | SPEC.md §2.5 |
| `src/lib/git/status.ts` | 34 | jsdoc | The files the remote and the app could not agree on. | SPEC.md §2.5 |
| `src/lib/git/status.ts` | 39 | jsdoc |  | SPEC.md §2.5 |
| `src/lib/git/sync.ts` | 29 | jsdoc |  | the code |
| `src/lib/git/sync.ts` | 53 | line | A token that ran out while the session was open is refreshed before the remote | the code |
| `src/lib/git/sync.ts` | 54 | line | is touched. A token that cannot be refreshed needs a new sign-in. | the code |
| `src/lib/git/sync.ts` | 77 | line | The local work is what caused the conflict, it is dropped with the clone. | the code |
| `src/lib/git/sync.ts` | 82 | line | The commit belongs on the default branch and on top of the remote. | the code |
| `src/lib/git/sync.ts` | 90 | line | The work that happened outside the app is committed and published right away. | the code |
| `src/lib/git/sync.ts` | 111 | line | The commits of the other writer are fetched and integrated. | the code |
| `src/lib/git/sync.ts` | 128 | line | The safety net: whatever is still local goes to the remote. | the code |
| `src/lib/git/ticket-source.ts` | 21 | jsdoc | List ticket markdown under a workspace-relative directory from HEAD. | the code |
| `src/lib/git/ticket-source.ts` | 25 | line | The date of the last change of every file, read once and cached per clone. | the code |
| `src/lib/git/ticket-source.ts` | 37 | line | The content of every ticket is read in one process, not one per ticket. | the code |
| `src/lib/git/ticket-source.ts` | 54 | jsdoc |  | the code |
| `src/lib/git/ticket-source.ts` | 81 | line | The content of every card is read in one process, not one per card. | the code |
| `src/lib/git/ticket-source.ts` | 93 | line | The map is keyed by the path of the repository root, the entry of the | the code |
| `src/lib/git/ticket-source.ts` | 94 | line | lane by the path of its tree. | the code |
| `src/lib/git/ticket-source.ts` | 103 | jsdoc | The markdown of the ticket, as it is in HEAD. | the code |
| `src/lib/git/ticket-source.ts` | 108 | jsdoc | Absolute path of the ticket in the working copy. | the code |
| `src/lib/git/ticket-source.ts` | 110 | jsdoc | Path of the ticket inside the repository. | the code |
| `src/lib/git/ticket-source.ts` | 112 | jsdoc | Phase folder the ticket sits in. | the code |
| `src/lib/git/ticket-source.ts` | 118 | jsdoc |  | the code |
| `src/lib/git/ticket-source.ts` | 140 | jsdoc | Check whether a directory exists in HEAD, without materializing it. | the code |
| `src/lib/git/ticket-source.ts` | 149 | jsdoc | List the immediate subdirectory names from HEAD. | the code |
| `src/lib/git/ticket-source.ts` | 166 | jsdoc | Count ticket files per phase folder from HEAD. | the code |
| `src/lib/horizon.ts` | 11 | jsdoc |  | the code |
| `src/lib/horizon.ts` | 21 | jsdoc | The key of the frontmatter of a ticket that carries its horizon. | the code |
| `src/lib/horizon.ts` | 24 | jsdoc | The key of the frontmatter of the registry that carries the horizons. | the code |
| `src/lib/horizon.ts` | 27 | jsdoc | The number of characters of the name of a horizon that a pill of a card holds. | the code |
| `src/lib/horizon.ts` | 30 | jsdoc |  | the code |
| `src/lib/horizon.ts` | 42 | jsdoc | The registry of the horizons cannot be read, so it cannot be written. | the code |
| `src/lib/horizon.ts` | 50 | jsdoc | The horizons of a workspace that was created today. | the code |
| `src/lib/horizon.ts` | 53 | jsdoc | A horizon name: letters, digits, a dash or an underscore. | the code |
| `src/lib/horizon.ts` | 56 | jsdoc | Whether a name can be the name of a horizon. | the code |
| `src/lib/horizon.ts` | 61 | jsdoc |  | the code |
| `src/lib/horizon.ts` | 86 | jsdoc | The body of a registry that was never written. | the code |
| `src/lib/horizon.ts` | 92 | jsdoc |  | the code |
| `src/lib/horizon.ts` | 109 | line | The registry does not exist yet: it is written with the default body. | the code |
| `src/lib/horizon.ts` | 118 | line | The key is not in the block as a line of its own — it stands in a flow | the code |
| `src/lib/horizon.ts` | 119 | line | mapping, for example. The block is written as a YAML document, so the | the code |
| `src/lib/horizon.ts` | 120 | line | shape of the block stays as it is. | the code |
| `src/lib/horizon.ts` | 124 | line | The value of the key spans the rest of its line and the indented lines | the code |
| `src/lib/horizon.ts` | 125 | line | behind it — the list of the names. | the code |
| `src/lib/horizon.ts` | 133 | jsdoc |  | the code |
| `src/lib/horizon.ts` | 146 | jsdoc | The lines of the frontmatter that carry the list of the names. | the code |
| `src/lib/horizon.ts` | 152 | jsdoc |  | the code |
| `src/lib/horizon.ts` | 164 | jsdoc |  | the code |
| `src/lib/horizon.ts` | 182 | jsdoc |  | the code |
| `src/lib/horizon.ts` | 190 | jsdoc | A line of the frontmatter that carries the list of the names of the horizons. | the code |
| `src/lib/horizon.ts` | 193 | jsdoc | The line of the frontmatter that carries the key of the horizon. | the code |
| `src/lib/horizon.ts` | 196 | line | A comment behind the key survives the write. | the code |
| `src/lib/horizon.ts` | 201 | jsdoc |  | the code |
| `src/lib/horizon.ts` | 218 | line | The file carries no frontmatter: a block with the key is written in front of it. | the code |
| `src/lib/horizon.ts` | 225 | line | The key sits in a block that no line carries — a flow mapping, for example. | the code |
| `src/lib/horizon.ts` | 229 | line | The key is written in another case — it is taken away and the key of | the code |
| `src/lib/horizon.ts` | 230 | line | the horizon is written, so the file carries one key. | the code |
| `src/lib/horizon.ts` | 235 | line | The key is nowhere in the block: there is nothing to remove. | the code |
| `src/lib/horizon.ts` | 239 | line | The key is missing and no line carries it. The key is written as a line | the code |
| `src/lib/horizon.ts` | 240 | line | of the block, as long as the block takes it — a broken block keeps its | the code |
| `src/lib/horizon.ts` | 241 | line | lines that way. A block that does not take the line — a flow mapping, for | the code |
| `src/lib/horizon.ts` | 242 | line | example — is written as a YAML document, so the block stays valid YAML | the code |
| `src/lib/horizon.ts` | 243 | line | and the other keys keep their place. | the code |
| `src/lib/horizon.ts` | 250 | line | The block is no map: the line keeps the block readable. | the code |
| `src/lib/horizon.ts` | 264 | jsdoc | The block of the frontmatter with the key of the horizon appended to it. | the code |
| `src/lib/horizon.ts` | 270 | jsdoc | Whether the content carries the key of the horizon with the given name. | the code |
| `src/lib/horizon.ts` | 278 | jsdoc |  | the code |
| `src/lib/horizon.ts` | 288 | jsdoc | A name that is not in the list yet is added at its end. | the code |
| `src/lib/horizon.ts` | 294 | jsdoc | The new name of a horizon takes the place of the old one. | the code |
| `src/lib/horizon.ts` | 299 | jsdoc |  | the code |
| `src/lib/horizon.ts` | 320 | jsdoc | A horizon is removed, the other ones keep their place. | the code |
| `src/lib/horizon.ts` | 325 | jsdoc |  | the code |
| `src/lib/horizon.ts` | 337 | jsdoc |  | the code |
| `src/lib/image-assets.ts` | 1 | jsdoc |  | the code |
| `src/lib/image-assets.ts` | 12 | jsdoc |  | the code |
| `src/lib/image-assets.ts` | 17 | jsdoc | The last part of a path: `notes/todo.md` → `todo.md`. | the code |
| `src/lib/image-assets.ts` | 23 | jsdoc | The folder of a path: `notes/todo.md` → `notes`, `todo.md` → `.`. | the code |
| `src/lib/image-assets.ts` | 29 | jsdoc | The extension of a file name, with the dot: `photo.PNG` → `.png`. | the code |
| `src/lib/image-assets.ts` | 36 | jsdoc | The name of a file without its extension. | the code |
| `src/lib/image-assets.ts` | 43 | jsdoc | The image types the app takes. | the code |
| `src/lib/image-assets.ts` | 46 | jsdoc | The maximum size of an image, in bytes. | the code |
| `src/lib/image-assets.ts` | 49 | jsdoc | The extension of a file name, when it is an image the app takes. | the code |
| `src/lib/image-assets.ts` | 55 | jsdoc | Is the path the path of an image? | the code |
| `src/lib/image-assets.ts` | 60 | jsdoc |  | the code |
| `src/lib/image-assets.ts` | 71 | jsdoc |  | the code |
| `src/lib/image-assets.ts` | 90 | jsdoc | The link of an image in a document: the path relative to the document. | the code |
| `src/lib/image-assets.ts` | 97 | jsdoc | Does the target of a markdown link point at the image? | the code |
| `src/lib/image-assets.ts` | 105 | jsdoc |  | the code |
| `src/lib/image-assets.ts` | 132 | jsdoc | The markdown anchor of an image. | the code |
| `src/lib/image-assets.ts` | 138 | jsdoc |  | the code |
| `src/lib/image-links.ts` | 1 | jsdoc |  | SPEC.md §9.10 |
| `src/lib/image-links.ts` | 13 | jsdoc | The route that serves the bytes of a file of the repository. | SPEC.md §9.10 |
| `src/lib/image-links.ts` | 16 | jsdoc |  | SPEC.md §9.10 |
| `src/lib/image-links.ts` | 26 | jsdoc |  | SPEC.md §9.10 |
| `src/lib/image-links.ts` | 37 | line | The workspace folder of the document: the link may not leave it. | SPEC.md §9.10 |
| `src/lib/image-links.ts` | 55 | jsdoc |  | SPEC.md §9.10 |
| `src/lib/image-upload.ts` | 1 | jsdoc |  | the code |
| `src/lib/image-upload.ts` | 14 | jsdoc | The bytes of a file as base64, in chunks that do not blow the stack. | the code |
| `src/lib/image-upload.ts` | 24 | jsdoc |  | the code |
| `src/lib/image-upload.ts` | 38 | jsdoc | The answer of an upload: the link of the picture and the document it went into. | the code |
| `src/lib/image-upload.ts` | 40 | jsdoc | The link of the picture, relative to the document. | the code |
| `src/lib/image-upload.ts` | 42 | jsdoc | The hash of the document after the write; null when the document was not written. | the code |
| `src/lib/image-upload.ts` | 44 | jsdoc | The content of the document after the write; null when the document was not written. | the code |
| `src/lib/image-upload.ts` | 48 | jsdoc |  | the code |
| `src/lib/image-upload.ts` | 84 | jsdoc | The names of the files that are not images. | the code |
| `src/lib/inbox-sort.ts` | 1 | jsdoc |  | the code |
| `src/lib/inbox-sort.ts` | 11 | jsdoc | The order of the items: by name (the default) or by the last change. | the code |
| `src/lib/inbox-sort.ts` | 14 | jsdoc | The cookie keeps the order for a year. | the code |
| `src/lib/inbox-sort.ts` | 26 | jsdoc | The order the user has chosen; the name order, if nothing was chosen yet. | the code |
| `src/lib/inbox-sort.ts` | 31 | jsdoc | Remember the order the user has chosen. | the code |
| `src/lib/inbox-sort.ts` | 37 | line | A browser without cookies keeps the order of this page only. | the code |
| `src/lib/kanban-board.ts` | 1 | jsdoc |  | SPEC.md §6.4 |
| `src/lib/kanban-board.ts` | 9 | jsdoc | The width of a lane of the board. | SPEC.md §6.4 |
| `src/lib/kanban-board.ts` | 12 | jsdoc | The gap between two lanes. | SPEC.md §6.4 |
| `src/lib/kanban-board.ts` | 15 | jsdoc | The padding around the board, on each side. | SPEC.md §6.4 |
| `src/lib/kanban-board.ts` | 18 | jsdoc | The smallest width of a lane: below it the cards of the lane break. | SPEC.md §6.4 |
| `src/lib/kanban-board.ts` | 21 | jsdoc | The width of a folded lane: a slim bar with the name of the phase on it. | SPEC.md §6.4 |
| `src/lib/kanban-board.ts` | 24 | jsdoc |  | SPEC.md §6.4 |
| `src/lib/kanban-board.ts` | 34 | jsdoc |  | SPEC.md §6.4 |
| `src/lib/kanban-board.ts` | 44 | jsdoc |  | SPEC.md §6.4 |
| `src/lib/kanban-board.ts` | 53 | jsdoc |  | SPEC.md §6.4 |
| `src/lib/kanban-board.ts` | 62 | jsdoc |  | SPEC.md §6.4 |
| `src/lib/kanban-board.ts` | 71 | jsdoc |  | SPEC.md §6.4 |
| `src/lib/kanban-card.ts` | 9 | jsdoc |  | the code |
| `src/lib/kanban-card.ts` | 21 | jsdoc | The size of a card when nothing was chosen. | the code |
| `src/lib/kanban-card.ts` | 24 | jsdoc | The label of a size, for the selector and for the tests. | the code |
| `src/lib/kanban-card.ts` | 29 | jsdoc |  | the code |
| `src/lib/kanban-card.ts` | 44 | jsdoc | The day of a timestamp, in the `YYYY-MM-DD` form. | the code |
| `src/lib/kanban-card.ts` | 50 | jsdoc |  | the code |
| `src/lib/kanban-card.ts` | 77 | jsdoc |  | the code |
| `src/lib/kanban-card.ts` | 93 | jsdoc |  | the code |
| `src/lib/kanban-card.ts` | 105 | jsdoc |  | the code |
| `src/lib/kanban-order.ts` | 5 | jsdoc |  | the code |
| `src/lib/kanban-order.ts` | 24 | jsdoc | The lanes the user arranges by hand. | the code |
| `src/lib/kanban-order.ts` | 34 | jsdoc | The lanes that are ordered by the date the card entered them. | the code |
| `src/lib/kanban-order.ts` | 37 | jsdoc |  | the code |
| `src/lib/kanban-order.ts` | 43 | jsdoc |  | the code |
| `src/lib/kanban-order.ts` | 54 | jsdoc | Is the lane one of the two terminal lanes? | the code |
| `src/lib/kanban-order.ts` | 59 | jsdoc |  | the code |
| `src/lib/kanban-order.ts` | 73 | jsdoc |  | the code |
| `src/lib/kanban-order.ts` | 88 | jsdoc |  | the code |
| `src/lib/kanban-order.ts` | 96 | jsdoc |  | the code |
| `src/lib/kanban-order.ts` | 115 | jsdoc |  | the code |
| `src/lib/kanban-order.ts` | 131 | jsdoc |  | the code |
| `src/lib/kanban-order.ts` | 149 | jsdoc |  | the code |
| `src/lib/kanban-order.ts` | 165 | line | A card without a row of its own phase has no entry date: it goes to | the code |
| `src/lib/kanban-order.ts` | 166 | line | the end of the lane. | the code |
| `src/lib/kanban-order.ts` | 181 | jsdoc | Sort the cards of one lane: the top of the lane first. | the code |
| `src/lib/kanban-order.ts` | 186 | jsdoc |  | the code |
| `src/lib/kanban-order.ts` | 213 | jsdoc | The largest key of a lane, or `null` for an empty lane. | the code |
| `src/lib/kanban-order.ts` | 223 | jsdoc | The smallest key of a lane, or `null` for an empty lane. | the code |
| `src/lib/kanban-order.ts` | 233 | jsdoc |  | the code |
| `src/lib/kanban-order.ts` | 247 | jsdoc |  | the code |
| `src/lib/kanban-order.ts` | 269 | jsdoc |  | the code |
| `src/lib/kanban-order.ts` | 293 | jsdoc |  | the code |
| `src/lib/kanban-order.ts` | 303 | jsdoc |  | the code |
| `src/lib/kanban-order.ts` | 318 | jsdoc |  | the code |
| `src/lib/kanban-order.ts` | 337 | jsdoc |  | the code |
| `src/lib/kanban-order.ts` | 345 | jsdoc | Write a rank as a number the user can read and edit. | the code |
| `src/lib/kanban-order.ts` | 355 | jsdoc |  | the code |
| `src/lib/kanban-order.ts` | 366 | jsdoc |  | the code |
| `src/lib/kanban-order.ts` | 385 | jsdoc |  | the code |
| `src/lib/kanban-order.ts` | 419 | jsdoc |  | the code |
| `src/lib/kanban-order.ts` | 435 | jsdoc |  | the code |
| `src/lib/kanban-order.ts` | 453 | jsdoc |  | the code |
| `src/lib/kanban-order.ts` | 463 | jsdoc |  | the code |
| `src/lib/kanban-phase-config.ts` | 3 | jsdoc |  | the code |
| `src/lib/kanban-task-toggle.ts` | 4 | jsdoc |  | the code |
| `src/lib/kanban-task-toggle.ts` | 17 | jsdoc | The text of the task item in a line of the file. | the code |
| `src/lib/kanban-task-toggle.ts` | 24 | jsdoc |  | the code |
| `src/lib/kanban-task-toggle.ts` | 49 | jsdoc | The outcome of a toggle of a task. | the code |
| `src/lib/kanban-task-toggle.ts` | 51 | jsdoc | Did the write work? | the code |
| `src/lib/kanban-task-toggle.ts` | 53 | jsdoc | The message for the error popup — empty when the write worked. | the code |
| `src/lib/kanban-task-toggle.ts` | 55 | jsdoc | Did the file change in the meantime? | the code |
| `src/lib/kanban-task-toggle.ts` | 59 | jsdoc |  | the code |
| `src/lib/leave-tracker.ts` | 1 | jsdoc |  | the code |
| `src/lib/leave-tracker.ts` | 28 | jsdoc | Size and modification time of the file when the entry was written. | the code |
| `src/lib/leave-tracker.ts` | 33 | jsdoc |  | the code |
| `src/lib/leave-tracker.ts` | 56 | jsdoc | Read all entries from the JSON Lines DB | the code |
| `src/lib/leave-tracker.ts` | 71 | line | Skip malformed lines | the code |
| `src/lib/leave-tracker.ts` | 78 | jsdoc | Get a single entry by path | the code |
| `src/lib/leave-tracker.ts` | 84 | jsdoc | Replace one change; the file holds only the latest entry per path | the code |
| `src/lib/leave-tracker.ts` | 99 | line | Write through a temporary file and rename so a crash cannot truncate the database. | the code |
| `src/lib/leave-tracker.ts` | 120 | jsdoc | The content hash and size of a file in HEAD. | the code |
| `src/lib/leave-tracker.ts` | 136 | jsdoc |  | the code |
| `src/lib/leave-tracker.ts` | 146 | jsdoc |  | the code |
| `src/lib/leave-tracker.ts` | 172 | jsdoc | Mark a file as done | the code |
| `src/lib/leave-tracker.ts` | 180 | jsdoc | Reopen a file (mark as open) | the code |
| `src/lib/leave-tracker.ts` | 188 | jsdoc | Keep done (update md5_at_done to current md5) | the code |
| `src/lib/leave-tracker.ts` | 196 | jsdoc | Scan the repository and return all tracked files with current state | the code |
| `src/lib/leave-tracker.ts` | 208 | line | The content of every tracked file is read in one process, not one per file. | the code |
| `src/lib/leave-tracker.ts` | 217 | line | The marker in the file decides whether the file is done. The database only | the code |
| `src/lib/leave-tracker.ts` | 218 | line | holds the hash that tells a modified file from an untouched one. | the code |
| `src/lib/leave-tracker.ts` | 250 | jsdoc | Every tracked file of the repository, relative to the workspace root. | the code |
| `src/lib/leave-tracker.ts` | 264 | jsdoc | Get status summary for all tracked files | the code |
| `src/lib/navigation-spec.ts` | 1 | jsdoc |  | the code |
| `src/lib/navigation-spec.ts` | 10 | jsdoc | How a view presents the files of the repository. | the code |
| `src/lib/navigation-spec.ts` | 12 | jsdoc | A plain list of files, without folders. | the code |
| `src/lib/navigation-spec.ts` | 14 | jsdoc | Folder navigation, folders open on a click. | the code |
| `src/lib/navigation-spec.ts` | 16 | jsdoc | A list of projects, a click opens the kanban board of the project. | the code |
| `src/lib/navigation-spec.ts` | 18 | jsdoc | The file explorer: one folder at a time, with breadcrumb and actions. | the code |
| `src/lib/navigation-spec.ts` | 20 | jsdoc | The settings of the app. | the code |
| `src/lib/navigation-spec.ts` | 24 | jsdoc | The route of the view. | the code |
| `src/lib/navigation-spec.ts` | 26 | jsdoc | The label in the sidebar. | the code |
| `src/lib/navigation-spec.ts` | 28 | jsdoc | The label in the mobile tab bar, when it is shorter. | the code |
| `src/lib/navigation-spec.ts` | 30 | jsdoc | How the view presents the files. | the code |
| `src/lib/navigation-spec.ts` | 32 | jsdoc | The repository folder the view reads. Empty means the repository root. | the code |
| `src/lib/navigation-spec.ts` | 36 | jsdoc | The main menu of the sidebar, in the order it is shown. | the code |
| `src/lib/navigation-spec.ts` | 44 | jsdoc | The file list sits in its own bar, below the divider. | the code |
| `src/lib/navigation-spec.ts` | 53 | jsdoc | The file explorer sits below the file list. | the code |
| `src/lib/navigation-spec.ts` | 62 | jsdoc | Settings stays at the bottom of the sidebar. | the code |
| `src/lib/navigation-spec.ts` | 70 | jsdoc |  | the code |
| `src/lib/navigation-spec.ts` | 77 | jsdoc | Every entry of the menu, in the order it is shown. | the code |
| `src/lib/navigation-spec.ts` | 80 | jsdoc | The entries of the mobile tab bar: the menu plus the two file views. | the code |
| `src/lib/parsers/ticketParser.ts` | 30 | jsdoc |  | the code |
| `src/lib/parsers/ticketParser.ts` | 43 | jsdoc |  | the code |
| `src/lib/parsers/ticketParser.ts` | 75 | line | The heading of the tasks is the heading of the format. Any other heading | the code |
| `src/lib/parsers/ticketParser.ts` | 76 | line | — the obsolete `## Tasks from code review` for example — is not a | the code |
| `src/lib/parsers/ticketParser.ts` | 77 | line | section of the ticket and its lines are not read. | the code |
| `src/lib/parsers/ticketParser.ts` | 86 | jsdoc |  | the code |
| `src/lib/parsers/ticketParser.ts` | 116 | line | The pipe that opens the row and the pipe that closes it are not cells. | the code |
| `src/lib/parsers/ticketParser.ts` | 128 | jsdoc |  | the code |
| `src/lib/parsers/ticketParser.ts` | 138 | line | The frontmatter is cut out before the title is read: a YAML comment | the code |
| `src/lib/parsers/ticketParser.ts` | 139 | line | inside the block must not become the title of the ticket. | the code |
| `src/lib/parsers/ticketParser.ts` | 142 | line | The frontmatter is cut out of the file before it is parsed, so the line | the code |
| `src/lib/parsers/ticketParser.ts` | 143 | line | of the body is not the line of the file. The offset gives the line of the | the code |
| `src/lib/parsers/ticketParser.ts` | 144 | line | file again — the toggle of a task has to land in the file. | the code |
| `src/lib/parsers/ticketParser.ts` | 183 | line | The line of the file: the toggle of the task flips this line. | the code |
| `src/lib/parsers/ticketParser.ts` | 228 | line | The frontmatter is the only source of the metadata of a ticket: every | the code |
| `src/lib/parsers/ticketParser.ts` | 229 | line | key of the block is read, and a key of the file outside the block is | the code |
| `src/lib/parsers/ticketParser.ts` | 230 | line | not read at all. | the code |
| `src/lib/parsers/ticketParser.ts` | 245 | line | The horizon of the ticket is read in one place — the reader of the model | the code |
| `src/lib/parsers/ticketParser.ts` | 246 | line | of the horizons, so the card of a ticket and the members of a horizon | the code |
| `src/lib/parsers/ticketParser.ts` | 247 | line | agree on the horizon of a ticket. | the code |
| `src/lib/path-decode.ts` | 1 | jsdoc |  | the code |
| `src/lib/path-decode.ts` | 11 | jsdoc | Decode a path segment once. A malformed escape is kept as it is. | the code |
| `src/lib/path-decode.ts` | 20 | jsdoc | Decode a whole path, segment by segment. The separators stay separators. | the code |
| `src/lib/path-decode.ts` | 25 | jsdoc |  | the code |
| `src/lib/path-decode.ts` | 37 | jsdoc | Encode a path for a URL: one encoding per segment, the separators stay separators. | the code |
| `src/lib/path-guard.ts` | 60 | jsdoc |  | SPEC.md §4.1 |
| `src/lib/path-href.ts` | 1 | jsdoc | Build an app link whose path segments are safe for `?` and `#` in file names. | the code |
| `src/lib/project-meta.ts` | 8 | jsdoc |  | the code |
| `src/lib/project-meta.ts` | 28 | jsdoc | The name of the file that holds the metadata of a project. | the code |
| `src/lib/project-meta.ts` | 31 | jsdoc | The path of the metadata file of a project, relative to the board root. | the code |
| `src/lib/project-meta.ts` | 36 | jsdoc | The known project types. Any other value renders too, trimmed to three characters. | the code |
| `src/lib/project-meta.ts` | 41 | jsdoc | The slug of the project. | the code |
| `src/lib/project-meta.ts` | 43 | jsdoc | The type of the project, or null when the file carries none. | the code |
| `src/lib/project-meta.ts` | 45 | jsdoc | The code repository, without the protocol. Only for a `dev` project. | the code |
| `src/lib/project-meta.ts` | 47 | jsdoc |  | the code |
| `src/lib/project-meta.ts` | 54 | jsdoc | The metadata of a project without a `project.md`. | the code |
| `src/lib/project-meta.ts` | 59 | jsdoc |  | the code |
| `src/lib/project-meta.ts` | 70 | jsdoc |  | the code |
| `src/lib/project-meta.ts` | 88 | line | The order is a number or nothing: a broken order never breaks the | the code |
| `src/lib/project-meta.ts` | 89 | line | overview, it falls back to the derived key. | the code |
| `src/lib/project-meta.ts` | 101 | jsdoc |  | the code |
| `src/lib/project-meta.ts` | 111 | line | The keys that are not owned by the app stay as they are. | the code |
| `src/lib/project-meta.ts` | 127 | line | The order belongs to the workspace, not to the app: the key stays as it is | the code |
| `src/lib/project-meta.ts` | 128 | line | when the metadata is written. It is only written when the caller knows it | the code |
| `src/lib/project-meta.ts` | 129 | line | — the create of a project and the write of an order. | the code |
| `src/lib/project-order.ts` | 6 | jsdoc |  | SPEC.md §6.3 |
| `src/lib/project-order.ts` | 24 | jsdoc | The key of the order in the frontmatter of the project file. | SPEC.md §6.3 |
| `src/lib/project-order.ts` | 27 | jsdoc |  | SPEC.md §6.3 |
| `src/lib/project-order.ts` | 33 | jsdoc | A project that can be ordered. | SPEC.md §6.3 |
| `src/lib/project-order.ts` | 35 | jsdoc | The slug of the project — it identifies the project in the list. | SPEC.md §6.3 |
| `src/lib/project-order.ts` | 37 | jsdoc | The order out of the frontmatter, null when the project has none. | SPEC.md §6.3 |
| `src/lib/project-order.ts` | 41 | jsdoc |  | SPEC.md §6.3 |
| `src/lib/project-order.ts` | 54 | jsdoc |  | SPEC.md §6.3 |
| `src/lib/project-order.ts` | 72 | jsdoc | The effective key of one project of a list. | SPEC.md §6.3 |
| `src/lib/project-order.ts` | 77 | jsdoc |  | SPEC.md §6.3 |
| `src/lib/project-order.ts` | 91 | jsdoc | The list without the moved project. | SPEC.md §6.3 |
| `src/lib/project-order.ts` | 101 | jsdoc | A card of the grid, as a rectangle on the screen. | SPEC.md §6.3 |
| `src/lib/project-order.ts` | 109 | jsdoc |  | SPEC.md §6.3 |
| `src/lib/project-order.ts` | 121 | jsdoc |  | SPEC.md §6.3 |
| `src/lib/project-order.ts` | 150 | jsdoc |  | SPEC.md §6.3 |
| `src/lib/project-order.ts` | 171 | jsdoc |  | SPEC.md §6.3 |
| `src/lib/project-order.ts` | 184 | jsdoc |  | SPEC.md §6.3 |
| `src/lib/project-order.ts` | 197 | jsdoc |  | SPEC.md §6.3 |
| `src/lib/project-order.ts` | 209 | line | The frontmatter cannot be read: it is kept as it is and the order is | SPEC.md §6.3 |
| `src/lib/project-order.ts` | 210 | line | added as a line of the raw block. | SPEC.md §6.3 |
| `src/lib/project-order.ts` | 234 | jsdoc |  | SPEC.md §6.3 |
| `src/lib/reload.ts` | 1 | jsdoc |  | SPEC.md §9.11 |
| `src/lib/reload.ts` | 8 | line | eslint-disable-next-line @next/next/no-location-assign-relative-destination -- a full p... | SPEC.md §9.11 |
| `src/lib/reload.ts` | 12 | jsdoc |  | SPEC.md §9.11 |
| `src/lib/reload.ts` | 20 | line | eslint-disable-next-line @next/next/no-location-assign-relative-destination -- a full p... | SPEC.md §9.11 |
| `src/lib/remark-html-tables.ts` | 3 | jsdoc |  | the code |
| `src/lib/remark-html-tables.ts` | 29 | jsdoc |  | the code |
| `src/lib/remark-html-tables.ts` | 42 | jsdoc |  | the code |
| `src/lib/remark-html-tables.ts` | 61 | jsdoc |  | the code |
| `src/lib/remark-html-tables.ts` | 89 | jsdoc |  | the code |
| `src/lib/remark-html-tables.ts` | 99 | jsdoc |  | the code |
| `src/lib/serializers/ticketSerializer.ts` | 3 | jsdoc |  | the code |
| `src/lib/store.ts` | 13 | line | Projects | SPEC.md §9.9 |
| `src/lib/store.ts` | 17 | line | Tickets (indexed by project/id for O(1) lookup) | SPEC.md §9.9 |
| `src/lib/store.ts` | 23 | line | Docs | SPEC.md §9.9 |
| `src/lib/store.ts` | 28 | line | Agent Status | SPEC.md §9.9 |
| `src/lib/store.ts` | 32 | line | File Watcher | SPEC.md §9.9 |
| `src/lib/store.ts` | 36 | line | UI State | SPEC.md §9.9 |
| `src/lib/store.ts` | 40 | line | Sidebar | SPEC.md §9.9 |
| `src/lib/store.ts` | 44 | line | Kanban | SPEC.md §9.9 |
| `src/lib/store.ts` | 50 | line | Projects | SPEC.md §9.9 |
| `src/lib/store.ts` | 54 | line | Tickets | SPEC.md §9.9 |
| `src/lib/store.ts` | 69 | line | Docs | SPEC.md §9.9 |
| `src/lib/store.ts` | 84 | line | Agent Status | SPEC.md §9.9 |
| `src/lib/store.ts` | 88 | line | File Watcher | SPEC.md §9.9 |
| `src/lib/store.ts` | 92 | line | UI State | SPEC.md §9.9 |
| `src/lib/store.ts` | 96 | line | Sidebar | SPEC.md §9.9 |
| `src/lib/store.ts` | 100 | line | Kanban | SPEC.md §9.9 |
| `src/lib/task-list.ts` | 1 | jsdoc |  | SPEC.md §6.4 |
| `src/lib/task-list.ts` | 12 | jsdoc | The marker of a task item: the bracket with the state inside. | SPEC.md §6.4 |
| `src/lib/task-list.ts` | 15 | jsdoc |  | SPEC.md §6.4 |
| `src/lib/task-list.ts` | 23 | jsdoc | The marker of a task item in one line of the file. | SPEC.md §6.4 |
| `src/lib/task-list.ts` | 25 | jsdoc | The place of the `[` in the line. | SPEC.md §6.4 |
| `src/lib/task-list.ts` | 27 | jsdoc | Is the task done? | SPEC.md §6.4 |
| `src/lib/task-list.ts` | 31 | jsdoc |  | SPEC.md §6.4 |
| `src/lib/task-list.ts` | 51 | jsdoc |  | SPEC.md §6.4 |
| `src/lib/theme.ts` | 35 | jsdoc | Call once at the top of the component tree to hydrate from localStorage | the code |
| `src/lib/types.ts` | 1 | line | ============================================ | the code |
| `src/lib/types.ts` | 2 | line | FILE SYSTEM TYPES | the code |
| `src/lib/types.ts` | 3 | line | ============================================ | the code |
| `src/lib/types.ts` | 17 | jsdoc |  | the code |
| `src/lib/types.ts` | 37 | line | e.g., "DASH-019" | the code |
| `src/lib/types.ts` | 38 | line | e.g., "openclaw-kanban-dashboard" | the code |
| `src/lib/types.ts` | 39 | line | e.g., "DASH" | the code |
| `src/lib/types.ts` | 40 | line | e.g., 19 | the code |
| `src/lib/types.ts` | 48 | jsdoc | The horizon of the ticket — the name of the group it belongs to. | the code |
| `src/lib/types.ts` | 54 | line | e.g., "⏳" or "❌" | the code |
| `src/lib/types.ts` | 55 | line | Absolute path to file | the code |
| `src/lib/types.ts` | 62 | jsdoc | The line of the task in the file of the ticket, counted from 1. | the code |
| `src/lib/types.ts` | 109 | line | e.g., "research-findings", "feature-ideas", "run-report" | the code |
| `src/lib/use-explorer-path.ts` | 7 | jsdoc |  | the code |
| `src/lib/use-folder-tree.ts` | 8 | jsdoc | The tree as it comes from the repository. | the code |
| `src/lib/use-folder-tree.ts` | 10 | jsdoc | The same tree flattened into a plain list of files. | the code |
| `src/lib/use-folder-tree.ts` | 14 | jsdoc | Load the folder again. | the code |
| `src/lib/use-folder-tree.ts` | 20 | jsdoc | How often the folder is loaded again while the page is visible. | the code |
| `src/lib/use-folder-tree.ts` | 23 | jsdoc |  | the code |
| `src/lib/use-folder-tree.ts` | 43 | line | the id of the response that is on the screen | the code |
| `src/lib/use-folder-tree.ts` | 45 | line | the id of the request that is running | the code |
| `src/lib/use-folder-tree.ts` | 54 | line | a running request is never joined by a second one | the code |
| `src/lib/use-folder-tree.ts` | 72 | line | a response that is older than the one on the screen is dropped | the code |
| `src/lib/use-folder-tree.ts` | 81 | line | a failed refresh keeps the list that is on the screen | the code |
| `src/lib/use-folder-tree.ts` | 92 | line | a tab in the background does not poll | the code |
| `src/lib/version.ts` | 1 | jsdoc |  | the code |
| `src/lib/version.ts` | 10 | jsdoc | The version of `package.json`, without the `v`. | the code |
| `src/lib/version.ts` | 12 | jsdoc | The short hash of the build commit, or `dev` when it is unknown. | the code |
| `src/lib/version.ts` | 14 | jsdoc | The label of the build: `v{version} • {commit}`. | the code |
| `src/lib/version.ts` | 18 | jsdoc | The name of the service: the name of the package. | the code |
| `src/lib/version.ts` | 21 | jsdoc | The version of a build without a `package.json` version. | the code |
| `src/lib/version.ts` | 24 | jsdoc | The commit of a build without a git repository. | the code |
| `src/lib/version.ts` | 27 | jsdoc | The label of the build: `v{version} • {commit}`. | the code |
| `src/lib/version.ts` | 32 | jsdoc |  | the code |
| `src/lib/workspace-links.ts` | 3 | jsdoc |  | the code |
| `src/lib/workspace-read.ts` | 3 | jsdoc |  | the code |
| `src/lib/workspace-read.ts` | 19 | jsdoc | The commits of the workspace that can hold a file, the newest first. | the code |
| `src/lib/workspace-read.ts` | 24 | line | The default branch of the remote: the branch of the connection is the branch | the code |
| `src/lib/workspace-read.ts` | 25 | line | the app pushes to, the default branch is the one the clone was made from. | the code |
| `src/lib/workspace-read.ts` | 36 | jsdoc | Does the repository hold the ref? | the code |
| `src/lib/workspace-read.ts` | 42 | jsdoc |  | the code |
| `src/lib/workspace-read.ts` | 67 | jsdoc |  | the code |
| `src/lib/workspace-request.ts` | 18 | jsdoc | ISO date when the GitHub token runs out, empty when it does not expire. | SPEC.md §2.4 |
| `src/lib/workspace-request.ts` | 20 | jsdoc | The refresh token of GitHub, empty when there is none. | SPEC.md §2.4 |
| `src/lib/workspace-request.ts` | 23 | jsdoc | The session is dropped, when the token behind it is gone. | SPEC.md §2.4 |
| `src/lib/workspace-request.ts` | 25 | jsdoc | The state of a session: it ran out, or a newer sign-in replaced it. | SPEC.md §2.4 |
| `src/lib/workspace-request.ts` | 29 | jsdoc | All the local auth data of a login is deleted. | SPEC.md §2.4 |
| `src/lib/workspace-request.ts` | 39 | jsdoc |  | SPEC.md §2.4 |
| `src/lib/workspace-request.ts` | 74 | jsdoc | The workspace of a request, with everything the git operations need. | SPEC.md §2.4 |
| `src/lib/workspace-request.ts` | 77 | jsdoc |  | SPEC.md §2.4 |
| `src/lib/workspace-request.ts` | 90 | line | The session is over. A session that ran out ends the local auth data of its | SPEC.md §2.4 |
| `src/lib/workspace-request.ts` | 91 | line | login; a session that a newer sign-in replaced only loses the stale cookie. | SPEC.md §2.4 |
| `src/lib/workspace-request.ts` | 100 | line | A stored connection without a repository path means no project was chosen yet. | SPEC.md §2.4 |
| `src/lib/workspace-request.ts` | 101 | line | Falling back to an empty path would make the server's own folder the workspace. | SPEC.md §2.4 |
| `src/lib/workspace-request.ts` | 108 | line | The state of the app: the clone lives in it, the askpass script of git goes there. | SPEC.md §2.4 |
| `src/lib/workspace-request.ts` | 111 | line | A token that ran out while the session was open is refreshed before the write | SPEC.md §2.4 |
| `src/lib/workspace-request.ts` | 112 | line | reaches the remote. A token that cannot be refreshed is used as it is: the write | SPEC.md §2.4 |
| `src/lib/workspace-request.ts` | 113 | line | stays local and the push names the reason. | SPEC.md §2.4 |
| `src/lib/workspace-request.ts` | 121 | line | The session and the token are two halves of the access: a request without a | SPEC.md §2.4 |
| `src/lib/workspace-request.ts` | 122 | line | usable token gets nothing. The session is dropped, the user signs in again. | SPEC.md §2.4 |
| `src/lib/workspace-request.ts` | 128 | line | A token that GitHub proved dead ends the local auth data of the login. A | SPEC.md §2.4 |
| `src/lib/workspace-request.ts` | 129 | line | refusal that proves nothing (a 403 of a rate limit) keeps the data. | SPEC.md §2.4 |
| `src/proxy.ts` | 6 | line | `/connect` is public: the session cookie is `strict`, so it is not sent on the | SPEC.md §2.3 |
| `src/proxy.ts` | 7 | line | redirect that follows the sign-in with GitHub. The page itself asks the API, | SPEC.md §2.3 |
| `src/proxy.ts` | 8 | line | and the API answers with the session. | SPEC.md §2.3 |
| `src/proxy.ts` | 9 | line | `/api/health` is public: a health check carries no cookie. | SPEC.md §2.3 |
| `src/test/api-contract.test.ts` | 5 | jsdoc |  | the code |
| `src/test/api-contract.test.ts` | 20 | jsdoc | The section of the specification that holds the contract. | the code |
| `src/test/api-contract.test.ts` | 23 | jsdoc | The methods a route can answer. | the code |
| `src/test/api-contract.test.ts` | 49 | jsdoc | Every route of the app: the file path becomes the path, the exports the methods. | the code |
| `src/test/api-contract.test.ts` | 65 | jsdoc | The rows of the contract tables of the specification. | the code |
| `src/test/api-contract.test.ts` | 86 | jsdoc | The path parameters of a route: `project` and `id` of `/api/kanban/ticket/[project]/[id]`. | the code |
| `src/test/api-surface.test.ts` | 5 | jsdoc |  | the code |
| `src/test/api-surface.test.ts` | 15 | jsdoc |  | the code |
| `src/test/api-surface.test.ts` | 37 | line | the routes of the server are not the callers of the server | the code |
| `src/test/api-surface.test.ts` | 39 | line | the tests call the routes on purpose, the app does not | the code |
| `src/test/attachment-thumbnail.test.tsx` | 24 | line | The box keeps its size: the row does not become a column of wrapped text. | the code |
| `src/test/auth-cleanup.test.ts` | 74 | jsdoc | A login with a user, a token, a connection and a session. | the code |
| `src/test/auth-cleanup.test.ts` | 83 | jsdoc | The clone of a login on disk. | the code |
| `src/test/auth-cleanup.test.ts` | 175 | line | The session runs out after eight hours. | the code |
| `src/test/auth-cleanup.test.ts` | 188 | line | The store of the app runs out the session. | the code |
| `src/test/auth-cleanup.test.ts` | 195 | line | The auth data of the login is gone, the clone stays. | the code |
| `src/test/auth-cleanup.test.ts` | 212 | line | A new sign-in: the token gets a new id, the old session is replaced. | the code |
| `src/test/auth-cleanup.test.ts` | 222 | line | The credentials of the active sign-in stay untouched. | the code |
| `src/test/batch-blob-reads.test.ts` | 15 | line | Git operations are slow on a loaded machine; give them room. | the code |
| `src/test/batch-blob-reads.test.ts` | 26 | jsdoc | The directory of the recorder of the git calls: the host has to run it. | the code |
| `src/test/batch-blob-reads.test.ts` | 34 | jsdoc |  | the code |
| `src/test/branch-preparation.test.ts` | 13 | line | Git operations are slow on a loaded machine; give them room. | the code |
| `src/test/branch-preparation.test.ts` | 61 | line | The clone of the app fills the working tree after the clone. | the code |
| `src/test/branch-preparation.test.ts` | 98 | line | The other writer moves the remote ahead. | the code |
| `src/test/button-hover.test.tsx` | 50 | line | the ghost button has no background and no colour of its own | the code |
| `src/test/button-hover.test.tsx` | 56 | line | an inline background would win over every hover rule | the code |
| `src/test/commit-queue.test.ts` | 26 | line | Git operations are slow on a loaded machine; give them room. | the code |
| `src/test/connect-page.test.tsx` | 180 | line | A fixed two-column grid: the icon column and the text column. | the code |
| `src/test/connect-page.test.tsx` | 183 | line | The spinner is the first column, the label the second one. | the code |
| `src/test/connect-page.test.tsx` | 187 | line | The distance from the spinner to the label is the distance between the columns. | the code |
| `src/test/connect-page.test.tsx` | 201 | line | Nothing failed: there is no error in the row. | the code |
| `src/test/connect-page.test.tsx` | 203 | line | The row waits for a new connect. | the code |
| `src/test/connect-page.test.tsx` | 219 | line | The countdown keeps an even distance between the label and the number. | the code |
| `src/test/connect.test.ts` | 16 | line | Git operations are slow on a loaded machine; give them room. | the code |
| `src/test/connect.test.ts` | 22 | jsdoc | The four folders of the workspace, in the folder of the app. | the code |
| `src/test/connect.test.ts` | 25 | jsdoc | The registry of the horizons — it comes with every new workspace. | the code |
| `src/test/connect.test.ts` | 27 | jsdoc | The files a new workspace holds. | the code |
| `src/test/connect.test.ts` | 68 | line | A folder of the user that only looks like the board from the outside. | the code |
| `src/test/connect.test.ts` | 166 | line | The folder `projects` of the user holds no board: it stays where it is. | the code |
| `src/test/connect.test.ts` | 230 | line | The four folders of the app live in the folder of the app. | the code |
| `src/test/connect.test.ts` | 258 | line | The move is one commit: the history of the files stays intact. | the code |
| `src/test/connect.test.ts` | 263 | line | The file of the ticket is on the disk in its new place. | the code |
| `src/test/connect.test.ts` | 277 | line | The folder of the user stays where it is, the app gets its own folder. | the code |
| `src/test/connect.test.ts` | 281 | line | The move of the workspace would be a second commit. | the code |
| `src/test/connect.test.ts` | 304 | line | The root of the repository holds nothing of the app any more. | the code |
| `src/test/connect.test.ts` | 320 | line | No job ran for this login: the in-memory map has no entry. That is idle, not a | the code |
| `src/test/connect.test.ts` | 321 | line | failed connection. | the code |
| `src/test/connect.test.ts` | 406 | line | The copy that was moved aside is gone. The files of the login stay. | the code |
| `src/test/connect.test.ts` | 419 | line | The script belongs to the login, not to the state directory of everyone. | the code |
| `src/test/delete-item.test.tsx` | 51 | jsdoc | The tree request and the delete request are told apart by the method. | the code |
| `src/test/delete-item.test.tsx` | 71 | jsdoc | The confirm button of the open dialog. | the code |
| `src/test/delete-item.test.tsx` | 91 | line | a file carries a trash icon as well, it is deleted from the tree | the code |
| `src/test/delete-item.test.tsx` | 104 | line | the dialog is a child of the body: a card with a backdrop-filter would bind it | the code |
| `src/test/delete-item.test.tsx` | 105 | line | to the card, and in a long list it would land far below the fold | the code |
| `src/test/delete-item.test.tsx` | 146 | line | the tree is loaded again, so the folder is gone | the code |
| `src/test/doc-editor-done-toggle.test.tsx` | 26 | jsdoc |  | the code |
| `src/test/doc-editor-done-toggle.test.tsx` | 105 | line | The file is still done: the button keeps its state. | the code |
| `src/test/doc-editor-frontmatter.test.tsx` | 53 | line | the fields are a list, the delimiters are not rules | the code |
| `src/test/doc-editor-frontmatter.test.tsx` | 57 | line | the body is still there | the code |
| `src/test/doc-editor-frontmatter.test.tsx` | 83 | line | the editor holds the file as it is, frontmatter included | the code |
| `src/test/doc-editor-frontmatter.test.tsx` | 86 | line | a change that touches the body still saves the frontmatter | the code |
| `src/test/doc-editor-image-upload.test.tsx` | 21 | jsdoc | A file of the picker, without the bytes of a real image. | the code |
| `src/test/doc-editor-image-upload.test.tsx` | 30 | line | The spy of the confirmation belongs to its test: the next one counts its | the code |
| `src/test/doc-editor-image-upload.test.tsx` | 31 | line | own calls. | the code |
| `src/test/doc-editor-image-upload.test.tsx` | 37 | jsdoc | The answer of the upload — the test can hold it back. | the code |
| `src/test/doc-editor-image-upload.test.tsx` | 39 | jsdoc | The document of the editor — the default carries no task. | the code |
| `src/test/doc-editor-image-upload.test.tsx` | 43 | jsdoc | The answer of an upload that wrote the document on the server. | the code |
| `src/test/doc-editor-image-upload.test.tsx` | 92 | line | The file input of the picker — the app had none before this ticket. | the code |
| `src/test/doc-editor-image-upload.test.tsx` | 187 | line | The document is written by the upload: the user does not save it a second time. | the code |
| `src/test/doc-editor-image-upload.test.tsx` | 201 | line | The Save button does not wait for a change of the user. | the code |
| `src/test/doc-editor-image-upload.test.tsx` | 241 | line | The anchor is in the document once. | the code |
| `src/test/doc-editor-image-upload.test.tsx` | 275 | line | The hash of the written document is the one that the save expects. | the code |
| `src/test/doc-editor-image-upload.test.tsx` | 281 | line | The answer of the server carries neither the content nor the hash of the | the code |
| `src/test/doc-editor-image-upload.test.tsx` | 282 | line | document: the write of the document did not happen. | the code |
| `src/test/doc-editor-image-upload.test.tsx` | 303 | line | The change is not saved: the Save button stays usable. | the code |
| `src/test/doc-editor-image-upload.test.tsx` | 333 | line | The document is written: the editor holds no unsaved change. | the code |
| `src/test/doc-editor-image-upload.test.tsx` | 341 | line | The answer of the server carries no content: the document was not written. | the code |
| `src/test/doc-editor-image-upload.test.tsx` | 360 | line | The anchor is in the editor and not in the repository: it is unsaved. | the code |
| `src/test/doc-editor-image-upload.test.tsx` | 407 | line | The document is written: the editor holds no unsaved change. | the code |
| `src/test/doc-editor-image-upload.test.tsx` | 456 | line | The document is written: the editor holds no unsaved change. | the code |
| `src/test/doc-editor-image-upload.test.tsx` | 482 | line | The delete wrote the document without the anchor. | the code |
| `src/test/doc-editor-images.test.tsx` | 21 | jsdoc | A file of the drop, without the bytes of a real image. | the code |
| `src/test/doc-editor-mark-done.test.tsx` | 25 | jsdoc |  | the code |
| `src/test/doc-editor-mark-done.test.tsx` | 76 | line | the file is not marked done, so the button is still there | the code |
| `src/test/doc-editor-shortcuts.test.tsx` | 26 | jsdoc | The document of the test: it is loaded from the API and written back to it. | the code |
| `src/test/doc-editor-shortcuts.test.tsx` | 46 | jsdoc | The textarea of the editor; it appears when the editor is open. | the code |
| `src/test/doc-editor-shortcuts.test.tsx` | 78 | line | The key is swallowed by the shortcut: the text keeps its content. | the code |
| `src/test/doc-editor-task-list.test.tsx` | 34 | jsdoc | The calls of the fetch mock. | the code |
| `src/test/doc-editor-task-list.test.tsx` | 41 | jsdoc |  | the code |
| `src/test/doc-editor-task-list.test.tsx` | 76 | jsdoc | The body of the write of the document. | the code |
| `src/test/doc-editor-task-list.test.tsx` | 114 | line | the clicked line is the one that changed | the code |
| `src/test/doc-editor-task-list.test.tsx` | 116 | line | every other line is byte for byte the same | the code |
| `src/test/doc-editor-task-list.test.tsx` | 149 | line | the document is loaded again — the file in the repository wins | the code |
| `src/test/doc-editor-url.test.tsx` | 9 | line | The URL holds the path of the file: the segments are encoded there. | the code |
| `src/test/doc-editor-url.test.tsx` | 77 | line | The path is encoded once: the API decodes it and finds the file. | the code |
| `src/test/done-marker.test.ts` | 35 | jsdoc | A clone of a repository with one note in it. | the code |
| `src/test/done-marker.test.ts` | 106 | line | A status of a nested field is not the marker. | the code |
| `src/test/done-marker.test.ts` | 161 | line | The file carries the marker. | the code |
| `src/test/done-marker.test.ts` | 166 | line | The marker is committed. | the code |
| `src/test/done-marker.test.ts` | 227 | line | A file that is not markdown cannot carry a marker. | the code |
| `src/test/exec-capable.ts` | 6 | jsdoc |  | the code |
| `src/test/exec-capable.ts` | 26 | line | No directory of the host runs a script: the test skips itself. | the code |
| `src/test/exec-capable.ts` | 30 | jsdoc | Whether the host runs a script that is written into the directory. | the code |
| `src/test/file-explorer-index.test.tsx` | 33 | line | a file of the user is no document of BentoBoard, so it has no link | the code |
| `src/test/file-explorer-new-file.test.tsx` | 64 | line | The document goes into the file with the anchor of the picture. | the code |
| `src/test/file-list-multi-select.test.tsx` | 63 | jsdoc | The tree request and the delete request are told apart by the method. | the code |
| `src/test/file-list-multi-select.test.tsx` | 82 | jsdoc | The row of a file or a folder — the background of the row is the area that selects. | the code |
| `src/test/file-list-multi-select.test.tsx` | 90 | jsdoc | The confirm button of the open dialog. | the code |
| `src/test/file-list-multi-select.test.tsx` | 160 | line | the name of a folder opens it, without selecting the row | the code |
| `src/test/file-list-multi-select.test.tsx` | 185 | line | the trash can of any row deletes the selection | the code |
| `src/test/file-list-multi-select.test.tsx` | 190 | line | one question only: no name, no count of the files | the code |
| `src/test/file-list.test.tsx` | 74 | line | the folders of the root are open, so the workspace shows its own folders | the code |
| `src/test/file-list.test.tsx` | 89 | line | the project folder of the board holds the ticket | the code |
| `src/test/file-list.test.tsx` | 137 | line | the checkmark stands next to the file icon, on the left of the row | the code |
| `src/test/file-list.test.tsx` | 142 | line | an open file keeps its row as it was | the code |
| `src/test/file-list.test.tsx` | 157 | line | a file without a timestamp shows the placeholder, not an empty cell | the code |
| `src/test/file-list.test.tsx` | 192 | line | a file without a viewer is plain text, it has no link, but it can be deleted | the code |
| `src/test/file-list.test.tsx` | 216 | line | the dialog names the file before anything is deleted | the code |
| `src/test/file-list.test.tsx` | 230 | line | the tree is loaded again after the delete | the code |
| `src/test/file-tree.test.ts` | 19 | line | the input stays untouched, so toggling back renders the name order again | the code |
| `src/test/file-tree.test.ts` | 24 | line | 09:03:35+01:00 is 08:03:35 UTC, 09:00:00+00:00 is 09:00:00 UTC — | the code |
| `src/test/file-tree.test.ts` | 25 | line | the second one is the newer commit, although its text is the smaller one. | the code |
| `src/test/file-tree.test.ts` | 56 | line | the input stays untouched, so toggling back renders the name order again | the code |
| `src/test/folder-tree-refresh.test.tsx` | 29 | jsdoc | A tree with a folder that holds a folder. | the code |
| `src/test/folder-tree-refresh.test.tsx` | 131 | line | the tab comes back into the foreground → the folder is loaded again | the code |
| `src/test/folder-tree-refresh.test.tsx` | 153 | line | the focus comes while the request runs → no second request | the code |
| `src/test/folder-tree-refresh.test.tsx` | 164 | line | the next focus loads the folder again | the code |
| `src/test/folder-tree-refresh.test.tsx` | 225 | line | the folder the user opened is still open | the code |
| `src/test/fs-images.test.ts` | 35 | jsdoc | A clone of a repository with one note in it. | the code |
| `src/test/fs-images.test.ts` | 101 | line | The file is in the repository. | the code |
| `src/test/fs-images.test.ts` | 106 | line | The list holds the image. | the code |
| `src/test/fs-images.test.ts` | 119 | line | The image is in the working copy, but it was never committed. | the code |
| `src/test/fs-images.test.ts` | 164 | line | Nothing was deleted. | the code |
| `src/test/fs-images.test.ts` | 193 | line | The file is gone, the document is saved. | the code |
| `src/test/fs-images.test.ts` | 217 | line | The document and the picture sit in one commit. | the code |
| `src/test/fs-images.test.ts` | 243 | line | Neither the document nor the picture was written. | the code |
| `src/test/fs-images.test.ts` | 273 | line | Neither the document nor the picture was written. | the code |
| `src/test/fs-raw-broken-blob.test.ts` | 12 | line | The read of a blob returns nothing: the tree of the repository says how many | the code |
| `src/test/fs-raw-broken-blob.test.ts` | 13 | line | bytes the file holds, the read hands over none of them. | the code |
| `src/test/fs-raw-broken-blob.test.ts` | 41 | jsdoc | A clone of a repository with one picture in its assets folder. | the code |
| `src/test/fs-raw-broken-blob.test.ts` | 101 | line | The tree of the repository says the file holds bytes: an answer of `200` | the code |
| `src/test/fs-raw-broken-blob.test.ts` | 102 | line | with an empty body shows nothing in the browser and hides the cause. | the code |
| `src/test/fs-raw.test.ts` | 35 | jsdoc | A clone of a repository with one note and one image in its assets folder. | the code |
| `src/test/fs-raw.test.ts` | 47 | line | The path of the note of the evidence: a folder in a folder and a file name with dots. | the code |
| `src/test/fs-raw.test.ts` | 53 | line | The three assets of the note of the evidence, with their exact names. | the code |
| `src/test/fs-raw.test.ts` | 134 | line | Every byte value, so a read that goes through a string loses them. | the code |
| `src/test/fs-raw.test.ts` | 159 | line | The bytes of a blob are read into the memory of the server: a blob that | the code |
| `src/test/fs-raw.test.ts` | 160 | line | is bigger than the limit is refused instead of filling it. | the code |
| `src/test/fs-raw.test.ts` | 212 | line | The workspace of the deployed app is reached through a symlink: the data | the code |
| `src/test/fs-raw.test.ts` | 213 | line | directory is a link into the volume of the host. | the code |
| `src/test/fs-raw.test.ts` | 234 | line | The path of the list is the path in the repository: it does not climb out of it. | the code |
| `src/test/fs-raw.test.ts` | 249 | line | The clone of the deployed app: `--no-checkout`, so the working copy holds | the code |
| `src/test/fs-raw.test.ts` | 250 | line | nothing, and the commit of the branch is not the commit of the clone. | the code |
| `src/test/fs-raw.test.ts` | 270 | line | The asset is pushed after the clone was made: the branch holds it, the | the code |
| `src/test/fs-raw.test.ts` | 271 | line | `HEAD` of the clone does not. | the code |
| `src/test/fs-raw.test.ts` | 312 | line | The app writes the file into the working copy before the commit that | the code |
| `src/test/fs-raw.test.ts` | 313 | line | holds it exists. | the code |
| `src/test/fs-raw.test.ts` | 332 | line | The internals of the clone are next to the files of the user. | the code |
| `src/test/git-only-views.test.ts` | 16 | line | Git operations are slow on a loaded machine; give them room. | the code |
| `src/test/git-only-views.test.ts` | 42 | jsdoc | A node of the tree of the repository. | the code |
| `src/test/git-only-views.test.ts` | 102 | line | a second commit, so the files of the repository have different dates | the code |
| `src/test/git-only-views.test.ts` | 120 | line | Files that exist only in the working copy, without a commit. | the code |
| `src/test/git-only-views.test.ts` | 122 | line | The working copy of a committed file carries the marker of a done file — | the code |
| `src/test/git-only-views.test.ts` | 123 | line | the commit does not. The marker of the repository is the one that counts. | the code |
| `src/test/git-only-views.test.ts` | 167 | line | the file of the second commit is newer than the file of the first one | the code |
| `src/test/git-only-views.test.ts` | 221 | line | The working copy of the file says `status: done`, the commit does not. | the code |
| `src/test/git-only-views.test.ts` | 277 | line | the size of the list follows the workspace, not the size of the repository | the code |
| `src/test/git-only-views.test.ts` | 322 | line | the content keeps the frontmatter, the editor shows the file as it is | the code |
| `src/test/git-repo.test.ts` | 22 | line | Git operations are slow on a loaded machine; give them room. | the code |
| `src/test/git-repo.test.ts` | 110 | line | The identity of the host would change the author of a commit, so it is | the code |
| `src/test/git-repo.test.ts` | 111 | line | taken away for the tests of this file. | the code |
| `src/test/git-repo.test.ts` | 137 | line | The script runs through the shell of the host: some hosts mount the temp | the code |
| `src/test/git-repo.test.ts` | 138 | line | directory without the permission to run a file from it. | the code |
| `src/test/git-repo.test.ts` | 195 | line | the file of the first commit keeps its own commit — a shallow clone would | the code |
| `src/test/git-repo.test.ts` | 196 | line | only know the tip | the code |
| `src/test/git-repo.test.ts` | 202 | line | an older version of the app cloned the repository shallow | the code |
| `src/test/git-repo.test.ts` | 215 | line | the push filled the history of the shallow clone | the code |
| `src/test/git-repo.test.ts` | 254 | line | The dates are in UTC, so the browser and the server read the same string. | the code |
| `src/test/github-auth.test.ts` | 189 | line | A page, not a raw JSON error: the browser has something to show. | the code |
| `src/test/github-auth.test.ts` | 195 | line | The sign-in that is in flight is not overwritten. | the code |
| `src/test/github-auth.test.ts` | 213 | line | The old state is gone: the callback of the abandoned attempt fails. | the code |
| `src/test/github-auth.test.ts` | 219 | line | A cookie that outlived its sign-in: the state is unknown. | the code |
| `src/test/github-auth.test.ts` | 279 | line | The user restarts the sign-in: the old state is dropped. | the code |
| `src/test/github-auth.test.ts` | 286 | line | The callback of the abandoned attempt arrives with the old state. | the code |
| `src/test/github-auth.test.ts` | 296 | line | No session was created and GitHub was never asked for a token. | the code |
| `src/test/github-auth.test.ts` | 372 | line | The connection is there: the workspace is the place to go, not the connect page. | the code |
| `src/test/github-auth.test.ts` | 414 | line | A session that is not bound to a sign-in — the sessions of an earlier version | the code |
| `src/test/github-auth.test.ts` | 415 | line | of the app. They are not rotated, and the logout has to end them too. | the code |
| `src/test/github-auth.test.ts` | 426 | line | The logout works everywhere: the other session of the login is gone too. | the code |
| `src/test/github-auth.test.ts` | 512 | jsdoc | The start page asks `/api/me` first: only a 401 shows the sign-in button. | the code |
| `src/test/github-auth.test.ts` | 543 | line | The preview sits between the sign-in link and the workspaces. | the code |
| `src/test/github-auth.test.ts` | 561 | line | The answer is still on its way: no sign-in button, no false "logged out". | the code |
| `src/test/github-auth.test.ts` | 605 | line | The browser goes back to the start page, where the session is gone. | the code |
| `src/test/head-tickets.test.ts` | 17 | line | Git operations are slow on a loaded machine; give them room. | the code |
| `src/test/head-tickets.test.ts` | 156 | line | The dates come from the shared helper, so they are UTC ISO like the | the code |
| `src/test/head-tickets.test.ts` | 157 | line | dates of the file list. | the code |
| `src/test/health.test.ts` | 8 | jsdoc |  | the code |
| `src/test/health.test.ts` | 26 | line | The guard reads the configuration of the app; the health check answers | the code |
| `src/test/health.test.ts` | 27 | line | with the build alone. | the code |
| `src/test/health.test.ts` | 73 | line | The guard of the request lets the health check pass. | the code |
| `src/test/health.test.ts` | 75 | line | The route itself answers without a session. | the code |
| `src/test/horizon-board.test.tsx` | 82 | jsdoc |  | the code |
| `src/test/horizon-board.test.tsx` | 236 | line | The list of the horizons arrives with the answer of the API. | the code |
| `src/test/horizon-board.test.tsx` | 283 | line | The name of the horizon is not the value that shows every ticket. | the code |
| `src/test/horizon-list.test.tsx` | 29 | jsdoc |  | the code |
| `src/test/horizon-list.test.tsx` | 51 | jsdoc | The row of a horizon: the card that carries the name and the buttons. | the code |
| `src/test/horizon-list.test.tsx` | 59 | jsdoc | The dialog that is open. | the code |
| `src/test/horizon-list.test.tsx` | 102 | line | every lane of the board is there, none of them holds a ticket | the code |
| `src/test/horizon-list.test.tsx` | 108 | line | the lane of the ticket of the other horizon is not empty | the code |
| `src/test/horizon-list.test.tsx` | 183 | line | the confirmation names the horizon that is removed | the code |
| `src/test/horizon.test.ts` | 108 | line | The block stays valid YAML. | the code |
| `src/test/horizon.test.ts` | 245 | line | The other keys keep their place and the block stays valid YAML. | the code |
| `src/test/horizon.test.ts` | 258 | line | The block is no map: the key is written as a line of it, so the lines of | the code |
| `src/test/horizon.test.ts` | 259 | line | the block survive the write. | the code |
| `src/test/horizon.test.ts` | 292 | line | The new name takes the place of the old one, the old one stands behind | the code |
| `src/test/horizon.test.ts` | 293 | line | it: a ticket that names the old horizon stays inside the registry. | the code |
| `src/test/horizon.test.ts` | 333 | line | the centre of the target is the border: the pointer is not above it | the code |
| `src/test/horizons-route.test.ts` | 17 | line | Git operations are slow on a loaded machine; give them room. | the code |
| `src/test/horizons-route.test.ts` | 68 | jsdoc |  | the code |
| `src/test/horizons-route.test.ts` | 102 | line | The app checks the repository out, so the working copy holds the files. | the code |
| `src/test/horizons-route.test.ts` | 122 | jsdoc | The names of the registry, in their order. | the code |
| `src/test/horizons-route.test.ts` | 133 | jsdoc | The horizon of a ticket, read from the key of its frontmatter. | the code |
| `src/test/horizons-route.test.ts` | 217 | line | the ticket of the other horizon keeps its horizon | the code |
| `src/test/horizons-route.test.ts` | 255 | line | The user changed the registry in the working copy and did not commit it. | the code |
| `src/test/horizons-route.test.ts` | 268 | line | The frontmatter of the registry is broken: a write would throw the | the code |
| `src/test/horizons-route.test.ts` | 269 | line | names of the user away. | the code |
| `src/test/horizons-route.test.ts` | 283 | line | A second member of the horizon, in the folder that is written first. | the code |
| `src/test/horizons-route.test.ts` | 297 | line | The folder of the other member cannot be written. | the code |
| `src/test/horizons-route.test.ts` | 309 | line | The registry keeps its old names and every member keeps its key. | the code |
| `src/test/horizons-route.test.ts` | 319 | line | The folder of the registry cannot be written: the write of the file | the code |
| `src/test/horizons-route.test.ts` | 320 | line | fails, the folder of the members stays writable. | the code |
| `src/test/horizons-route.test.ts` | 332 | line | The member keeps its old key and the registry keeps its names. | the code |
| `src/test/inbox-page.test.tsx` | 24 | jsdoc | The names of the files of the inbox, in the order they are shown. | the code |
| `src/test/inbox-page.test.tsx` | 33 | line | the order of the inbox lives in a cookie, it must not leak into the next test | the code |
| `src/test/inbox-page.test.tsx` | 73 | line | the picked image is shown in the dialog | the code |
| `src/test/inbox-page.test.tsx` | 84 | line | The document goes into the note with the anchor of the picture. | the code |
| `src/test/inbox-page.test.tsx` | 91 | line | The note is written before the picture goes into it. | the code |
| `src/test/inbox-page.test.tsx` | 107 | line | no folder rows, only files | the code |
| `src/test/inbox-page.test.tsx` | 146 | line | The open files keep the icon of a document. | the code |
| `src/test/inbox-page.test.tsx` | 157 | line | the name order is the default | the code |
| `src/test/inbox-page.test.tsx` | 166 | line | the toggle switches the order back to the name | the code |
| `src/test/inbox-page.test.tsx` | 187 | line | the page loads the inbox again when the window regains focus | the code |
| `src/test/inbox-page.test.tsx` | 194 | line | the order the user has chosen is still there | the code |
| `src/test/inbox-page.test.tsx` | 210 | line | the page is loaded again, the order comes out of the cookie | the code |
| `src/test/input-glass.test.ts` | 7 | jsdoc |  | the code |
| `src/test/input-glass.test.ts` | 17 | jsdoc | The rule of a class, with the body of the rule. | the code |
| `src/test/kanban-board-width.test.tsx` | 28 | jsdoc | A card in the last lane of the board. | the code |
| `src/test/kanban-board-width.test.tsx` | 103 | line | The lane does not share the window any more: its width is the same in | the code |
| `src/test/kanban-board-width.test.tsx` | 104 | line | every window. | the code |
| `src/test/kanban-board-width.test.tsx` | 110 | line | The sidebar of the menu is open (256 pixels). | the code |
| `src/test/kanban-board-width.test.tsx` | 129 | jsdoc | The size of the scroller of the board — jsdom knows no layout. | the code |
| `src/test/kanban-board-width.test.tsx` | 188 | line | The lanes have a place in the window: the last lane is far to the right. | the code |
| `src/test/kanban-board-width.test.tsx` | 215 | line | The user scrolls to the right: the lane of the card is out of view. | the code |
| `src/test/kanban-board-width.test.tsx` | 223 | line | The drag of the card into the last lane, which is out of view. | the code |
| `src/test/kanban-board-width.test.tsx` | 246 | line | The board writes the new lane of the card. | the code |
| `src/test/kanban-board-width.test.tsx` | 282 | line | A click on the header of the lane folds it. | the code |
| `src/test/kanban-board-width.test.tsx` | 285 | line | The bar is on the screen, the card of the lane is not. | the code |
| `src/test/kanban-board-width.test.tsx` | 290 | line | The bar is slim, it wears the colour of the phase, it carries the name | the code |
| `src/test/kanban-board-width.test.tsx` | 291 | line | of the phase and the number of the cards. | the code |
| `src/test/kanban-board-width.test.tsx` | 296 | line | The colour of the phase stays on the bar, the name of the phase wears | the code |
| `src/test/kanban-board-width.test.tsx` | 297 | line | the text colour of the theme. | the code |
| `src/test/kanban-board-width.test.tsx` | 304 | line | A click on the bar unfolds the lane. | the code |
| `src/test/kanban-board-width.test.tsx` | 315 | line | The other lanes stay open. | the code |
| `src/test/kanban-board-width.test.tsx` | 321 | line | The sidebar of the menu is open (256 pixels). | the code |
| `src/test/kanban-board-width.test.tsx` | 329 | line | The lanes have their width in the window: a folded lane is a bar. | the code |
| `src/test/kanban-board-width.test.tsx` | 359 | line | The step is the width of an open lane, not the width of the bar. | the code |
| `src/test/kanban-board-width.test.tsx` | 370 | line | The board is wider than the window while the lanes are open. | the code |
| `src/test/kanban-board-width.test.tsx` | 381 | line | The user folds the lanes: the board fits into the window. | the code |
| `src/test/kanban-board-width.test.tsx` | 388 | line | The arrow follows the content of the board: it is dimmed and disabled. | the code |
| `src/test/kanban-board-width.test.tsx` | 404 | line | Every lane is folded: no lane is open any more. | the code |
| `src/test/kanban-board-width.test.tsx` | 413 | line | The step is the width of an open lane (330) and the gap behind it (16). | the code |
| `src/test/kanban-board-width.test.tsx` | 429 | line | The lanes have a place in the window: the last lane is far to the right. | the code |
| `src/test/kanban-board-width.test.tsx` | 454 | line | The lane of the card is folded: it is a bar without a drop target. | the code |
| `src/test/kanban-board-width.test.tsx` | 460 | line | The drag of the card over the folded lane. | the code |
| `src/test/kanban-board-width.test.tsx` | 487 | line | The card was not dropped into the folded lane, and it did not fall | the code |
| `src/test/kanban-board-width.test.tsx` | 488 | line | into the lane next to it: the drop is refused and the board says so. | the code |
| `src/test/kanban-board-width.test.tsx` | 521 | line | A host that scrolls smoothly: the position arrives later, the element | the code |
| `src/test/kanban-board-width.test.tsx` | 522 | line | holds the old one until then. | the code |
| `src/test/kanban-board-width.test.tsx` | 528 | line | The user scrolls to the third lane. | the code |
| `src/test/kanban-board-width.test.tsx` | 532 | line | The content of the board is replaced: the scroller is at the left edge. | the code |
| `src/test/kanban-board-width.test.tsx` | 535 | line | The tickets are refreshed. | the code |
| `src/test/kanban-board-width.test.tsx` | 543 | line | The board asks for the lane it remembers, on every refresh. | the code |
| `src/test/kanban-card-order.test.tsx` | 50 | jsdoc | The order of the names that are visible on the card. | the code |
| `src/test/kanban-card-priority.test.tsx` | 50 | jsdoc | The pill of the priority of the card. | the code |
| `src/test/kanban-card-task-toggle.test.tsx` | 55 | jsdoc | The mock of the fetch of the board: the read of the file and the write. | the code |
| `src/test/kanban-card-task-toggle.test.tsx` | 83 | jsdoc | The content that was written. | the code |
| `src/test/kanban-card-task-toggle.test.tsx` | 100 | line | The tasks sit in the lines 12 and 13 of the file. | the code |
| `src/test/kanban-card-task-toggle.test.tsx` | 124 | line | The open task comes first on the card. | the code |
| `src/test/kanban-card-task-toggle.test.tsx` | 154 | line | `fireEvent` returns false when the default of the event was prevented: | the code |
| `src/test/kanban-card-task-toggle.test.tsx` | 155 | line | the link of the card does not follow the click. | the code |
| `src/test/kanban-card-task-toggle.test.tsx` | 190 | line | The file changed since the board was read: a task was added above, so | the code |
| `src/test/kanban-card-task-toggle.test.tsx` | 191 | line | the task of the model moved down. | the code |
| `src/test/kanban-column.test.tsx` | 9 | jsdoc | A card in a lane. | the code |
| `src/test/kanban-column.test.tsx` | 37 | line | The board of a horizon holds lanes that cannot be folded. | the code |
| `src/test/kanban-column.test.tsx` | 74 | line | The number on the button of the header is the number of the cards of | the code |
| `src/test/kanban-column.test.tsx` | 75 | line | the lane: a screen reader has to hear it. | the code |
| `src/test/kanban-column.test.tsx` | 125 | line | The colour of the phase stays on the bar: the name of the phase wears | the code |
| `src/test/kanban-column.test.tsx` | 126 | line | the text colour of the theme, the tint of the phase colour behind it | the code |
| `src/test/kanban-column.test.tsx` | 127 | line | does not reach the contrast of 4.5:1 in the light theme. | the code |
| `src/test/kanban-order.test.ts` | 169 | line | The file was changed after the other card entered the lane: the date | the code |
| `src/test/kanban-order.test.ts` | 170 | line | of the last change is no fallback for the entry date. | the code |
| `src/test/kanban-order.test.ts` | 355 | jsdoc |  | the code |
| `src/test/kanban-order.test.ts` | 380 | line | The narrowed lane would count the index 0 — the write would land on the | the code |
| `src/test/kanban-order.test.ts` | 381 | line | place of a card of another horizon. | the code |
| `src/test/kanban-uncommitted-work.test.ts` | 16 | line | Git operations are slow on a loaded machine; give them room. | the code |
| `src/test/kanban-uncommitted-work.test.ts` | 27 | jsdoc | The edit of the working copy — it was never committed. | the code |
| `src/test/kanban-uncommitted-work.test.ts` | 42 | jsdoc | A request to the route of a ticket of the board. | the code |
| `src/test/kanban-uncommitted-work.test.ts` | 105 | line | The working copy stands at the content of HEAD before every test. | the code |
| `src/test/leave-db-not-committed.test.ts` | 11 | line | Git operations are slow on a loaded machine; give them room. | the code |
| `src/test/leave-db-not-committed.test.ts` | 31 | jsdoc | The clone of the app: the files of the repository are on the disk. | the code |
| `src/test/leave-db-not-committed.test.ts` | 88 | line | The bookkeeping of the app and the work of the user sit side by side. | the code |
| `src/test/leave-tracker.test.ts` | 104 | line | The edit dropped the marker: the file is open again. | the code |
| `src/test/leave-tracker.test.ts` | 121 | line | The change is seen: the hash of the file is a different one. | the code |
| `src/test/leave-tracker.test.ts` | 123 | line | A binary file carries no marker, so it is open. | the code |
| `src/test/lint-clean.test.ts` | 22 | line | The host writes a copy of the config next to it and puts a wrapper in its | the code |
| `src/test/lint-clean.test.ts` | 23 | line | place: only then the file of the repository is skipped. | the code |
| `src/test/lint-clean.test.ts` | 27 | line | The copy of the host is never a file of the repository. | the code |
| `src/test/loading-ui.test.tsx` | 174 | line | The in-memory map lost the job — a restart of the server. The workspace is | the code |
| `src/test/loading-ui.test.tsx` | 175 | line | still on the disk: the page loads, no connect job is reported. | the code |
| `src/test/markdown-view.test.tsx` | 31 | line | the body is still there | the code |
| `src/test/markdown-view.test.tsx` | 35 | line | the fences are not rules | the code |
| `src/test/markdown-view.test.tsx` | 64 | line | the fence stands between the fields and the body | the code |
| `src/test/markdown-view.test.tsx` | 110 | line | The two labels are on their own lines, not one paragraph. | the code |
| `src/test/new-project.test.ts` | 18 | line | Git operations are slow on a loaded machine; give them room. | the code |
| `src/test/new-project.test.ts` | 120 | line | every phase folder exists with a .gitkeep | the code |
| `src/test/new-project.test.ts` | 130 | line | the folders are committed | the code |
| `src/test/new-project.test.ts` | 196 | line | the file is committed with the folders | the code |
| `src/test/new-project.test.ts` | 247 | line | a board that was created before the project file existed | the code |
| `src/test/phase-route-note.test.ts` | 17 | line | Git operations are slow on a loaded machine; give them room. | the code |
| `src/test/phase-route-note.test.ts` | 44 | jsdoc | The commit that holds the ticket in `to-do` — every test starts there. | the code |
| `src/test/phase-route-note.test.ts` | 55 | jsdoc | A request to the phase route of a ticket. | the code |
| `src/test/phase-route-note.test.ts` | 64 | jsdoc | The rows of the phase history of the ticket that sits in the given phase. | the code |
| `src/test/phase-route-note.test.ts` | 120 | line | The ticket stands in `to-do` before every test. | the code |
| `src/test/phase-route-note.test.ts` | 164 | line | The table stays a table: the row has three cells, the phase and the date in front. | the code |
| `src/test/phase-route-note.test.ts` | 190 | line | The row of the return to `to-do` names the phase the ticket came from. | the code |
| `src/test/project-order-route.test.ts` | 17 | line | Git operations are slow on a loaded machine; give them room. | the code |
| `src/test/project-order-route.test.ts` | 78 | jsdoc | The order of every project of the list, in the order of the list. | the code |
| `src/test/project-order-route.test.ts` | 85 | jsdoc | The order out of the frontmatter of a project. | the code |
| `src/test/project-order-route.test.ts` | 144 | line | the new project carries an order | the code |
| `src/test/project-order-route.test.ts` | 146 | line | the list is in the alphabetical order, the projects without an order | the code |
| `src/test/project-order-route.test.ts` | 164 | line | charlie to the top of the list | the code |
| `src/test/project-order-route.test.ts` | 173 | line | the order is in the frontmatter of the project | the code |
| `src/test/project-order-route.test.ts` | 175 | line | the list has the new order | the code |
| `src/test/project-order-route.test.ts` | 178 | line | one file, one commit | the code |
| `src/test/project-order.test.ts` | 49 | line | The alphabetically first project without an order gets -1, the next -2. | the code |
| `src/test/project-order.test.ts` | 110 | line | The card is dropped between alpha (20) and gamma (10). | the code |
| `src/test/projects-page.test.tsx` | 39 | jsdoc | The list of the boards grows with every created project. | the code |
| `src/test/projects-page.test.tsx` | 42 | line | the list of the horizons reads its own route | the code |
| `src/test/projects-page.test.tsx` | 116 | line | the new board is in the list, without a manual reload | the code |
| `src/test/projects-page.test.tsx` | 142 | line | the dialog stays open | the code |
| `src/test/projects-page.test.tsx` | 227 | line | The header is the row that holds the name of the project. | the code |
| `src/test/projects-page.test.tsx` | 230 | line | The footer is the row of the pills: the button is not in it. | the code |
| `src/test/projects-page.test.tsx` | 233 | line | The button comes before the pills. | the code |
| `src/test/projects-page.test.tsx` | 245 | line | The full slug stays in the title, the truncated one shows the ellipsis. | the code |
| `src/test/projects-page.test.tsx` | 256 | line | A squeezed pill breaks its own text into two lines without this. | the code |
| `src/test/projects-page.test.tsx` | 258 | line | The pills share the free space of their row. | the code |
| `src/test/projects-page.test.tsx` | 282 | line | the list of the horizons stands below the cards of the projects | the code |
| `src/test/projects-page.test.tsx` | 318 | line | the repository belongs to a dev project | the code |
| `src/test/publish.test.ts` | 44 | jsdoc | The clone of the app: shallow, single branch, no checkout. | the code |
| `src/test/publish.test.ts` | 75 | jsdoc | Wait until the remote holds the commit. | the code |
| `src/test/publish.test.ts` | 117 | line | The other writer touches the same file. | the code |
| `src/test/publish.test.ts` | 122 | line | The app touches it as well. | the code |
| `src/test/publish.test.ts` | 135 | line | The clone follows the remote, the app commit is gone. | the code |
| `src/test/reconnect.test.ts` | 72 | jsdoc | A second writer pushes to the remote. | the code |
| `src/test/reconnect.test.ts` | 166 | line | The remote rewrote the file, the local edit cannot be merged: it is kept as a patch. | the code |
| `src/test/rename-status.test.ts` | 28 | line | Git operations are slow on a loaded machine; give them room. | the code |
| `src/test/repository-settings.test.ts` | 67 | line | The checkout of the login, with one commit. | the code |
| `src/test/repository-settings.test.ts` | 141 | line | The checkout is gone. | the code |
| `src/test/repository-settings.test.ts` | 144 | line | The connection is gone, the sign-in stays. | the code |
| `src/test/session-hardening.test.ts` | 151 | line | A new sign-in with a new token: the session of the earlier one is over. | the code |
| `src/test/session-hardening.test.ts` | 162 | line | A refresh keeps the sign-in: only the token changes. | the code |
| `src/test/settings-repository.test.tsx` | 99 | line | The dialog asks first, nothing is deleted yet. | the code |
| `src/test/settings-repository.test.tsx` | 117 | line | The URLs are matched exactly: '/api/github/connect' is a prefix of | the code |
| `src/test/settings-repository.test.tsx` | 118 | line | '/api/github/connection' and of the status URL. | the code |
| `src/test/settings-repository.test.tsx` | 142 | line | Nothing failed: the section shows no error. | the code |
| `src/test/setup.ts` | 3 | line | The tests do not talk to GitHub: a token is valid unless a test says otherwise. | the code |
| `src/test/setup.ts` | 6 | line | Mock window.matchMedia for jsdom environment | the code |
| `src/test/sidebar-links.test.tsx` | 125 | line | A button is centred by the browser default, so both rows carry text-left. | the code |
| `src/test/startup-config.test.ts` | 54 | line | The legacy variables may be named in the migration hint, but they are | the code |
| `src/test/startup-config.test.ts` | 55 | line | never offered as a setting. | the code |
| `src/test/store.test.ts` | 5 | line | Reset store before each test | the code |
| `src/test/sync.test.ts` | 28 | line | Git operations are slow on a loaded machine; give them room. | the code |
| `src/test/sync.test.ts` | 212 | line | The remote is the source of truth: the clone follows it. | the code |
| `src/test/sync.test.ts` | 220 | line | The clone is the remote now, the local commits are gone. | the code |
| `src/test/sync.test.ts` | 244 | line | The next cycle works again. | the code |
| `src/test/ticket-change-date.test.ts` | 13 | line | Git operations are slow on a loaded machine; give them room. | the code |
| `src/test/ticket-change-date.test.ts` | 27 | jsdoc | A commit with a date of its own, so the history carries two days. | the code |
| `src/test/ticket-change-date.test.ts` | 61 | line | The date of the creation is not the date of the last change. | the code |
| `src/test/ticket-change-date.test.ts` | 79 | line | An unrelated commit that is newer than the change of the ticket. | the code |
| `src/test/ticket-change-date.test.ts` | 101 | line | The first card is changed on one day, the second one on another day. | the code |
| `src/test/ticket-change-date.test.ts` | 113 | line | Every card carries the date of its own file, not the date of the lane. | the code |
| `src/test/ticket-frontmatter.test.ts` | 5 | jsdoc |  | the code |
| `src/test/ticket-horizon-control.test.tsx` | 39 | jsdoc |  | the code |
| `src/test/ticket-horizon-control.test.tsx` | 99 | line | the file of the ticket is read before the horizon can be written | the code |
| `src/test/ticket-horizon-control.test.tsx` | 111 | line | the file is written with the hash of the read | the code |
| `src/test/ticket-horizon-control.test.tsx` | 113 | line | the frontmatter of the ticket carries the horizon | the code |
| `src/test/ticket-horizon-control.test.tsx` | 126 | line | the ticket belongs to the horizon of the file | the code |
| `src/test/ticket-horizon-control.test.tsx` | 134 | line | the key is gone, the other keys stay | the code |
| `src/test/ticket-page.test.tsx` | 83 | line | The page carries a second textbox — the name of a new horizon — so the | the code |
| `src/test/ticket-page.test.tsx` | 84 | line | editor is asked for by its name. | the code |
| `src/test/ticket-scope.test.ts` | 21 | line | Git operations are slow on a loaded machine; give them room. | the code |
| `src/test/ticket-scope.test.ts` | 264 | line | A ticket that another tool wrote but did not commit yet. | the code |
| `src/test/ticketParser.test.ts` | 105 | line | The reader of the model and the parser name the same horizon, so the | the code |
| `src/test/ticketParser.test.ts` | 106 | line | card of the ticket and the members of the horizon agree. | the code |
| `src/test/token-expiry.test.ts` | 24 | line | The host removes the directory while a write of the store is still on its way: | the code |
| `src/test/token-expiry.test.ts` | 25 | line | the removal of the nested directories needs a retry. | the code |
| `src/test/token-expiry.test.ts` | 104 | line | The new token is kept for the next remote operation. | the code |
| `src/test/tree-list.test.ts` | 24 | line | Git operations are slow on a loaded machine; give them room. | the code |
| `src/test/version.test.tsx` | 73 | line | the start page reads the session: the fetch must answer, or the state | the code |
| `src/test/version.test.tsx` | 74 | line | update lands outside of act() | the code |
| `src/test/version.test.tsx` | 81 | line | the session is read: the sign-in button is there when the session is gone | the code |
| `src/test/workspace-docs.test.ts` | 7 | jsdoc |  | the code |
| `src/test/workspace-docs.test.ts` | 16 | jsdoc | The words the documentation uses for a number of folders. | the code |
| `src/test/workspace-docs.test.ts` | 36 | jsdoc | The folders of the workspace, as the README names them. | the code |
| `src/test/workspace-docs.test.ts` | 43 | line | The sentence that names the folders ends at the first full stop. | the code |
| `src/test/workspace-docs.test.ts` | 55 | jsdoc | The folders of the workspace, as the SPEC names them. | the code |
| `src/test/workspace-request.test.ts` | 46 | line | The default of the test setup: a token is valid unless a test says otherwise. | the code |
| `src/test/workspace-request.test.ts` | 154 | line | The lifetime of the old token — it ran out. | the code |
| `vitest.config.mts` | 10 | line | The test host renders slowly; the default 5s timeout cuts off valid runs. | the code |
