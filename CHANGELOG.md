# Changelog

All notable changes to the `bench` plugin.

Format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/); versions follow [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

The `SessionStart` hook reads this file and shows every entry between the last-initialized version and the newly installed one. Two things are required of every released version, and `scripts/lint.mjs` fails the build without them:

1. **A `## [x.y.z]` heading.** No section means the post-update report shows nothing.
2. **A `> one-line TL;DR` immediately under that heading.** The report leads with these. A full entry is too long to scan at session start, so the one-liner is what actually gets read; write it for someone who has not seen the diff.

Section headings (`### Added`, `### Fixed`, …) are rendered with an emoji in the report, so keep to the Keep a Changelog set.

## [2.6.2] - 2027-01-01

> Resume brings back a session whose worktree was removed, and says so when one cannot be reopened.

### Fixed

- **A removed worktree.** `bench-fleet resume` reopens the session in the main checkout and tells it that the worktree is gone.
- **Silent failures.** `resume` tries every session, then exits with an error that names each one it could not reopen. Before, it reported success or stopped at the first failure.
- **Empty sessions.** A session with no saved conversation, such as a finished cloud launcher, is no longer offered.

## [2.6.1] - 2026-12-31

> Resume no longer reopens idle sessions whose pane you closed.

### Fixed

- **`bench-fleet sessions` and `resume --all`.** An idle session stays closed only when herdr reports that its pane was closed. Paused, cut-off and lost sessions, and those from before a restart, still come back.
- **The `paused` mark** clears once the session runs again, and a hook that finishes late no longer erases it.

## [2.6.0] - 2026-12-31

> Run many sessions as one team: a scrum master, epic leads and workers, lanes that let low-risk work go to production alone, a safety hook for sessions without prompts, and cloud placement.

### Added

- **`bench-fleet` and the `fleet` skill.** `status`, `attention` and `digest` read every local and cloud session with its PR. `hq`, `epic`, `task` and `start` open sessions with the right brief, worktree and place. `tell` and `report` carry messages, `find` and `triage` collect findings outside the ticket, and `schedule` delivers the digest daily.
- **Lanes.** `bench-fleet lane` answers `ship` or `review` from the risk of a ticket or a diff. Auth, payments, secrets, migrations, infrastructure, API contracts, dependencies and agent instructions always bring one question to the owner. A check that never ran is not a pass.
- **`safety` hook.** Blocks what cannot be undone, asks before a merge in the review lane, a direct push to a base branch, a deploy or a publish, and pins ship merges to the checked commit. It holds in `bypassPermissions` mode. Claude Code 2.1.358 drops a hook's question when the same command also touches a protected path, so those become denials.
- **Recovery.** `bench-fleet sessions`, `resume` and `pause` reopen sessions that a crash, a restart or a pause cut off.
- **Links.** PR and issue references in a reply are drawn as links.
- **Cloud.** Every cloud brief carries the working rules, since plugins installed on a laptop do not load there. `cloud/setup.sh` installs bench in a cloud environment at a pinned commit.
- **`bench-fleet bar`.** Open worktrees, PRs waiting to merge and Claude usage, for the herdr status bar. The herdr mods and layout are in [herdr-bench-mods](https://github.com/josephi/herdr-bench-mods) and [herdr-bench-neon](https://github.com/josephi/herdr-bench-neon).
- **Rules** `autonomy`, `side-findings` and `pr-links`.

### Changed

- **solution-architect** states data size, hot path, budget and complexity in every design, chooses algorithms and data structures on purpose, and names the design pattern that fits or says none is needed.
- **task-completion** follows the lane: `ship` goes through merge and deploy without waiting, `review` is unchanged.

## [2.4.2] - 2026-12-01

> The one-off importer (`import.mjs`) and its `pending-adaptation/` staging folder are gone; the plugin no longer pulls from another repo.

### Removed

- **`import.mjs` and `npm run import`.** The initial migration is done, so the importer, its rename and protection tables, and the `pending-adaptation/` folder are removed, along with the README section that documented them.
- **`audience/*` / `portable/*` lint check.** Only the importer read these tags, so `npm run lint` no longer requires them.

### Changed

- **Neutral examples.** Example ticket keys, branch names and hostnames in skills, tests and docs now use `PROJ-` and `example.com`.

## [2.4.1] - 2026-11-21

> Git-ignored files (.env.local, backups/, scratch) can be edited on a base branch; the guard no longer sends you to the shell for machine config.

### Fixed

- **Guard carve-out for ignored files.** A write to a path the repo's `.gitignore` excludes (checked with `git check-ignore`) is allowed on `main`, by Edit/Write and by Bash. Tracked files are still denied, including a force-added ignored file, a symlink in an ignored folder that points at a tracked file, and a tracked file moved into an ignored folder (`mv` and `rsync --remove-source-files` now count their sources as writes). `.git/info/exclude` is no longer writable on a base branch, since it decides what counts as ignored.

## [2.4.0] - 2026-11-21

> New `implement-flow`: the session coordinates design ⇄ scrutiny, tests that fail first, implementation, a scrutinized review debated with the developer, and learned principles, instead of coding everything itself.

### Added

- **`implement-flow` skill.** The coordinator dispatches every step with a fixed format (Task / Requirements / Context / Constraints, all inline), collects architecture notes and migrations in transition first, and loops until the critic has no blocking objection (three rounds, then the user). Steps: design with the user's OK; tests first, which must fail for the right reason; implement without touching those tests; draft review (migration-aware; an undeclared departure is a question, not a finding; pattern suggestions only for more than one use), scrutinized, then debated finding by finding with the developer; learn principles on the user's OK; hand back.
- **`scrutinizer` agent.** Read-only contrarian: numbered objections graded blocking or minor, `NO BLOCKING OBJECTIONS` when clean. Checks scope creep, overengineering, architecture drift, unverified assumptions, hallucinated imports/keys/paths and copy-paste slips; on reviews, also missed and wrong findings and rubber-stamping.

### Changed

- **Architect, tester, developer and reviewer** carry their implement-flow rules: design toward migration targets; tests seen failing for the right reason; developer never edits the step-2 tests and verifies every import, key and path; reviewer drafts only inside the flow, treats migration direction as signal, and withdraws or holds findings in the debate.

## [2.3.0] - 2026-11-21

> Reviews check architecture, anti-patterns, conventions and design-pattern opportunities, ask you before posting an architecture deviation, and apply your principles from one user-level file that grows incrementally.

### Added

- **`review-principles` skill.** The owner's review principles live in `<config>/review-principles/principles.md`, in categories, with a scope and sources for each, shared by every repo. `scripts/principles.mjs new --repo` returns only the owner's PR comments since that repo's cursor, which is kept in the same file. Only unmistakable generated output is dropped; every other comment under the owner's login comes back with `agentSignals`, and the skill decides, keeping it when unsure. The window is (cursor, newest comment returned], compared as times, so nothing is skipped or fetched twice whatever the local clock. The skill folds the comments into principles and moves the cursor in one edit, even when nothing was kept. A `gh` failure is one line and exit 1; the review goes on with the file as it is.
- **code-reviewer step 0 and five lenses.** Step 0 loads the principles. Every review then checks architecture conformance (against CLAUDE.md, `docs/architecture`, ADRs and the module layout), anti-patterns, conventions, design-pattern opportunities (only with a concrete gain), and the owner's principles, and names the principles a PR breaks.
- **Decisions.** An architecture deviation is returned unposted, with a recommendation; the caller asks the owner and posts according to the answer. This is the one exception to "no second gate".

## [2.2.0] - 2026-11-21

> Bench cleans up after itself: merged worktrees and their Docker stacks go at session end, an open task's stacks stop, and everything works inside the claude-vm container.

### Added

- **Session-end cleanup** (`worktree-manager/scripts/session-end-cleanup.mjs`, replaces `prune-self-on-stop.mjs`). Removes every merged, clean worktree of the repo with its branch, and takes down its Compose stacks (containers, volumes, images they built). Stacks of worktrees this session worked in (ran in, or named in a `docker` command) come down even when the task is still open; the worktree and its data volumes stay. Merged worktrees with recent git activity from another session are left alone. Runs inside a 55 s budget with non-interactive git. Ownership comes from the compose working-dir label, so another session's stack is never touched. `<repo>/.claude/worktrees/<name>.keep-docker` keeps a worktree and its stack. Squash merges are detected. `--dry-run` shows the plan.
- **task-completion: cleanup after merge.** Stacks, worktree and branch go right after the merge, not only at session end.

### Changed

- **Skills call the plugin's own `bin/` helpers** (`${CLAUDE_SKILL_DIR}/../../bin/project-key`) instead of `~/bin`, which only existed on one Mac.
- **chrome-debug and gcloud-auth have a container path:** headless Chromium through the user-scope DevTools MCP, and `gcloud auth login --no-launch-browser` run by the user.
- **Status line command is home-relative** (`node "$HOME/…/bench-statusline.mjs"`), so one settings file works on a Mac and in a container; the ownership check treats both forms as the same command.
- **Worktree guard expands `~`** instead of letting a `~/…` path through unjudged.

## [2.1.0] - 2026-10-17

> Worktrees now live inside each repo at `.claude/worktrees/<name>`; the guard blocks `git worktree add` anywhere else.

### Added

- **Worktree location guard.** A `git worktree add` whose path is outside `<main-checkout>/.claude/worktrees` is denied, and the denial names the in-repo path to use instead. It applies to every project, including ones whose own docs show a sibling `../<repo>-<name>` path. `BENCH_ALLOW_ANY_WORKTREE_PATH=1` lifts it.
- **`git-per-task` rule: Worktrees section** stating the location.

### Fixed

- **Project lookup from a worktree.** `projectKey`, `bin/project-key`, `github-context` and `gcloud-auth` resolved the project from the checkout's folder name, so `.claude/worktrees/feat-42` matched nothing. They now use the main checkout's name.

## [2.0.0] - 2026-07-29

> Renamed from `claude-tools` to `bench` — the old name said nothing, and it prefixed every skill reference and env var.

### Changed

- **The plugin is now `bench`.** `claude-tools` carried no information: inside Claude Code every plugin is a Claude tool. The name appears constantly as a prefix, so a short, specific one pays for itself — `bench:task-start` rather than `claude-tools:task-start`, `BENCH_ALLOW_BASE_EDITS` rather than `CLAUDE_TOOLS_ALLOW_BASE_EDITS`.

  Everything downstream moved with it: the marketplace is `josephi-bench`, the install id is `bench@josephi-bench`, the plugin-data directory is `bench-josephi-bench`, the statusline launcher is `bench-statusline.mjs`, the managed `CLAUDE.md` block markers are `<!-- BEGIN bench rules -->`, and `rules/claude-tools-tools-first.md` became `rules/bench-tools-first.md`.

  Major rather than minor because the install identifier and all five env vars changed. Nothing had been installed from the old name yet, so there is no migration to perform — but if you did install 1.1.0, remove it with `/plugin uninstall claude-tools@josephi-claude-tools` first, since uninstall keys off the old guard file and marker block.

  The GitHub repository keeps its `josephi/claude-tools` slug, so `/plugin marketplace add josephi/claude-tools` is unchanged.

## [1.1.0] - 2026-07-29

> The plugin now enforces its own conventions through hooks instead of asking the model to remember them, and the five project-aware skills finally ship.

### Added

- **A hook system, ported from the work plugin and retargeted at this toolchain.** Five hooks, wired through `hooks/hooks.json`:

  `guard` denies `Edit`/`Write`/`MultiEdit`/`NotebookEdit` while HEAD is on a base branch, and reads `Bash` commands for write targets (`>`, `>>`, `tee`, `sed -i`, `cp`/`mv` destinations, `dd of=`) so a redirect into a base-branch checkout is caught too. The shell half is a deterrent rather than a gate — the source says so plainly, because a maintainer who believes otherwise stops checking. The gate is the optional `pre-commit` backstop, which needs no shell parsing because git already knows the branch by then.

  `route` matches the submitted prompt against `hooks/routing.json` and injects a directive naming the skill or agent that should handle it. This exists because the tools-first rule sits in `CLAUDE.md`, the lowest-salience position in the context window, competing with ~40 skill descriptions. `UserPromptSubmit` context lands next to the prompt instead, and only when a route actually matches.

  `nudge` attaches a convention reminder to a tool result at the moment the convention becomes relevant — editing a test file surfaces `testing-conventions`, adding a `logger.info` surfaces `log-standards`, committing surfaces the push half of `git-per-task`.

  `session-identity` names the session and the terminal tab from the branch. `check-init` asks for `setup` after an install or update, and renders this changelog.

- **`issue-ref`, replacing the work plugin's Jira-key detection.** A Jira key (`PROJ-27347`) carries its own signal in the letter prefix; a GitHub issue is a bare number and carries none. So detection is marker-driven — `#42`, `gh-42`, `issue 42` — and a bare number never matches. That drops the entire denylist the work version needed (`utf-8`, `sha-256`, `CVE-2024-1234`) because nothing matches without a marker in the first place.

- **The five project-aware skills**, previously stranded in an unmerged PR: `personal-projects` (the writer) plus `github-context`, `gcloud-auth`, `chrome-debug` and `deploy-status` (the readers), all sharing the `projects.<key>` registry in `<config-dir>/settings.local.json`. `.mcp.json` ships the `chrome-devtools` server alongside them.

- **`setup` and `uninstall` skills**, and a `CHANGELOG.md` the update report can read.

### Changed

- **`task-context` resolves projects from the registry rather than `service.json`.** Work repos carry a `service.json` at the root; personal repos do not. Resolution now mirrors `bin/project-key` (exact key on the repo basename, then `match` globs) but natively, because this runs on every prompt and `project-key` spawns bash plus python3.

- **`worktree-manager` uses `${CLAUDE_SKILL_DIR}` and `${CLAUDE_PLUGIN_ROOT}`** instead of hardcoded `~/.claude/...` paths, which pointed at the wrong tree entirely given this profile lives in `~/.claude-personal`.

- **`deslop` fires when prose is merely requested**, not only when it is being drafted in front of you, and its trigger list names Discord and GitHub Issues rather than Slack and Jira.

- **`git-per-task` protects `develop` too**, and says that routing around the rule with a shell write is the same edit wearing a disguise.

## [1.0.0] - 2026-07-22

> First packaged release — the rules, skills and agents that had been living loose in the config dir, with an importer that pulls portable items from the work repo.

### Added

- Rules compiled into `CLAUDE.md` by `generate-claude-md.mjs`, covering execution style, git-per-task, PR review and comment scope, PR labels, prior-art-first, code comments, chat formatting, node import style, and build/test principles.
- Skills for the personal flow: `task-start`, `task-completion`, `plan-workflow`, `refactor-flow`, `github-issues`, `git-conventions`, `testing-conventions`, `log-standards`, `deslop`, `effort-estimation`, `worktree-manager`, the `review-*` checklists, and the monitor pair.
- Agents: `code-reviewer`, `senior-developer`, `solution-architect`, `qa-automation`, `scrum-master`, `business-analyst`.
- `import.mjs`, which pulls items from the work `ai-tools` repo by their `audience` / `portable` frontmatter, queues adaptations, and protects locally diverged files from being clobbered.
