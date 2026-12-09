# BentoBoard

A kanban board that lives in your Git repository.

BentoBoard keeps tickets and documents in a connected GitHub repository. The repository is the source of truth.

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

BentoBoard works in four workspaces: `projects/`, `research/`, `inbox/` and `skills/`. Each project under `projects/` has one folder per status; dragging a card moves the file and records the phase. `project.md` holds `name`, `type` and `repo`. A ticket is one markdown file whose name is its id and whose body holds Description, Tasks, Acceptance Criteria, Questions & Assumption Check, Metadata, Phase History and Attempts.

```text
projects/bentoboard/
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

```yaml
---
name: bentoboard
type: dev
repo: github.com/admantium-sg/bentoboard
---
```

Setup, configuration and the developer workflow: [DEVELOPMENT.md](DEVELOPMENT.md). Behaviour details: [SPEC.md](SPEC.md).
