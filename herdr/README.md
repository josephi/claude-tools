# Herdr layout for the session fleet

A neon layout for the [Herdr](https://herdr.dev) desktop app (built and tested on 0.1.21, Linux): agents with pixel pets on the left, terminals in the middle, and what needs you on the right.

```sh
node herdr/install.mjs --switch
```

`--dry-run` shows the changes, `--uninstall` removes them. Replaced files are kept in Herdr's `backups/` folder. Your pets and other layouts stay.

## What you get

| Part | What it does |
|---|---|
| `bench-neon` | the theme and the layout |
| `bench-side` | the agents list: a pet per session, and a mark for the scrum master (crown), epic leads (flag) and workers (wrench). Rename a session in Claude Code, on any device, and its tab follows |
| `bench-inbox` | "Needs you": open questions, waiting PRs, finished sessions, findings and the fleet. A click goes to the session or the PR. The arrow on a PR goes to the session that owns it |
| `bench-bar` | the bottom bar: open worktrees, PRs waiting to merge, and your Claude limits. A click on each shows the details: go to a worktree, open a PR, or see the limits with their reset times and tokens per model |
| `bench-review` | the diff of a session: staged, not staged, the whole branch, or a PR. Click a line to comment, then send every comment to that session at once |
| `bench-gh` | Ctrl-click a GitHub PR or issue link in a terminal to see its state, checks and reviews |

Questions come from Herdr and show at once. PRs, findings and the fleet come from `bench-fleet`, at most once a minute and only while the window is visible.

In a review, the up and down arrows change file, Ctrl+Enter saves a comment and Esc cancels. Comments survive a restart. They are cleared only after the session received them.

## Commands

Open the palette (Ctrl+Shift+P) and type `Bench`: review, resume stopped sessions, pause every session and close, show or hide Needs you, go to the first thing that needs you.

`--keys` also binds these where they are free, only while this layout shows:

| Key | Action |
|---|---|
| Ctrl+Shift+R | review the changes of this session |
| Ctrl+Shift+I | show or hide Needs you |
| Ctrl+Shift+J | go to the first thing that needs you |

This is opt-in because Herdr stops adding new default shortcuts to a `keys.json` that was edited.

## Where it comes from

The code of both sources, at the commits below, was searched for network calls, programs, file access, `eval` and hidden Unicode. No hidden Unicode was found. The only code built from text is in a neon-arcade script that draws its own README picture.

[herdr-pets](https://github.com/giuliocapecchi/herdr-pets), commit `1245cab`, is MIT with Apache 2.0 parts. `bench-side` is derived from it; see its `NOTICE`.

| It uses | For | Here |
|---|---|---|
| Network | an optional pets server, off until you enter its address and token | removed, with the token and its settings |
| Programs | `git` to read repositories, `hc` to pin agents and manage machines | only pinning is left |
| Files | its own `data/pets` folder | the same folder, so a collection you have carries over |

[neon-arcade](https://github.com/kallcyte/neon-arcade), commit `c1bfd73`, has no licence for its code or art, so nothing was copied. The theme, the role marks and the layout here are our own.

| It uses | For | Here |
|---|---|---|
| Network | nothing in the mod | not used |
| Programs | `git` and `hc` in the mod. Its `apply.sh` edits the settings of up to 17 apps | not used, never run |

## What these mods can do

Herdr mods are trusted code. These run `git` (read only), `gh pr view`, `gh pr diff`, `gh issue view`, `hc send`, `hc label` and `bench-fleet`. Arguments are passed as a list, never through a shell. They open only `github.com` and `claude.ai` addresses, and make no network call of their own.

## Tests

`node herdr/tests/review.test.mjs`, and the same for `inbox` and `install`. After a change, also run `herdr-app check herdr/mods/<name>`.
