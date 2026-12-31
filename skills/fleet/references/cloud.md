# Bench in cloud sessions

Checked against the Claude Code docs and version 2.1.358 on 2026-12-31.

| Source | Loads in a cloud session |
|---|---|
| Plugin installed on the laptop | no |
| Marketplace declared in the repo's `.claude/settings.json` | no |
| Plugin added to your claude.ai account | yes, in sessions started afterwards |
| `CLAUDE.md`, `.claude/skills`, `.claude/agents`, `.claude/rules` committed in the repo | yes |
| Files written by the environment's setup script | yes |

Two ways to give cloud sessions the whole bench. One is enough.

1. **Account plugin.** Add bench at claude.ai/customize/plugins. In a local session, "save the bench plugin to my account" does the same and asks first.
2. **Setup script.** Paste `cloud/setup.sh` from this repo into the cloud environment's setup script, with `BENCH_REF` set to the commit you trust. The container then has the rules, skills and agents under `~/.claude`.

Without either, the brief from `bench-fleet task` still carries the working rules.

## What differs there

- GitHub's GraphQL API is blocked, so `gh pr` and `gh issue` fail. Use `gh api` with REST paths.
- The laptop's safety hooks do not run. Protect the base branch on GitHub, so a merge needs a PR whoever starts it.
- Put keys in the environment's network secrets, not in its variables, which every user of the environment can read.
