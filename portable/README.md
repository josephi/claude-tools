# bench-portable

The parts of the `bench` Claude Code plugin that work without a terminal: conventions, review checklists, writing skills and the specialist personas. Built by `npm run build:portable` from the same sources as `bench`.

## What's in it

| Kind | Skills |
|---|---|
| Conventions | `bench-conventions` (every rule except tool routing) |
| Writing | `deslop`, `chat-nontechnical` |
| Code | `git-conventions`, `log-standards`, `testing-conventions`, `plan-workflow` |
| Review checklists | `review-javascript`, `review-dotnet`, `review-sql` |
| Personas (agents as skills) | `code-reviewer`, `solution-architect`, `senior-developer`, `qa-automation`, `scrutinizer`, `business-analyst`, `scrum-master` |

## What's left out, and why

- **Hooks** (`guard`, `route`, `nudge`, statusline): chat and Cowork have no Claude Code hook events to attach them to.
- **Shell-bound skills** (`task-start`, `task-completion`, `worktree-manager`, `deploy-status`, `gcloud-auth`, `gcp-*`, `chrome-debug`, `visual-testing`, `setup`, ...): they drive `git`, `gh`, `gcloud` or a browser on your machine.
- **`bin/` helpers and the `projects.<key>` registry**: they read local config files.

For the full plugin on desktop, use the **Code** tab in Claude Desktop, which is Claude Code and installs `bench` the normal way.

## Install

- **Cowork (Claude Desktop):** open `bench-portable.plugin` and accept it.
- **Claude chat (web, desktop, mobile):** Settings → Capabilities (Skills) → upload each zip from `claude-ai/skills/`. Uploaded skills sync to the mobile apps; they cannot be uploaded from mobile.
- **Always-on rules in chat:** paste `claude-ai/project-instructions.md` into a Project's instructions.
