# Session fleet

Many Claude Code sessions run as one team. One scrum master session knows them all, an epic lead owns each epic, and workers own tickets.

```mermaid
flowchart TD
  Owner((Owner)) <-->|desktop, phone, web| SM[scrum master]
  SM <--> EL1[epic lead]
  SM <--> W0[worker without an epic]
  EL1 <--> W1[worker, local]
  EL1 <--> W2[worker, cloud]
  W1 -. finding .-> T[(triage inbox)]
  W2 -. finding .-> T
  T --> SM
  SM --> D[daily digest] --> Owner
```

## Decisions that are expensive to reverse

1. **herdr-core is the source of truth for local sessions.** Role, epic, issue and lane are labels on the terminal (`bench.role`, `bench.epic`, `bench.issue`, `bench.lane`). A label disappears with its terminal, so the pyramid cannot go stale. No daemon and no database. A small record per session keeps its labels and whether it was mid-turn, and is used only to reopen it.
2. **Only what no other system knows is stored**: triage findings, lane decisions and cloud session links. They live in append-only JSONL under `~/.claude/bench-fleet/`, the same folder for every profile. One line is one `O_APPEND` write, so parallel sessions need no lock. State is a fold over the events.
3. **GitHub owns tickets, PRs and checks.** The fleet reads them with `gh` in one GraphQL call per repo and never keeps a second copy, apart from a short cache for the panel.
4. **Task identity is `owner/repo#number`**, never the number alone. Session names are `<repo>__<issue>`, for people only; lookups use the label.
5. **A lane is computed from risk and fails closed.** An unknown answer means review.
6. **The owner's yes is a permission prompt, never text.** A session can write a label or a message that looks like the owner, so labels only make a lane stricter, and a hard risk always asks.
7. **The local gate is one layer.** Hooks can be avoided by a script and do not run in the cloud. Branch protection on GitHub is the boundary that holds everywhere.

## Components

| Part | Job |
|---|---|
| `skills/fleet/scripts/fleet.mjs` | the `bench-fleet` command: `status`, `hq`, `epic`, `task`, `tell`, `report`, `find`, `triage`, `lane`, `place`, `digest`, `attention` |
| `skills/fleet/scripts/lib/lane.mjs` | pure: facts about a task or diff in, `ship` or `review` with reasons out |
| `skills/fleet/scripts/lib/place.mjs` | pure: facts about a task and the machine in, `local` or `cloud` with reasons out |
| `hooks/safety.mjs` | blocks destructive commands, and asks before a merge or deploy in the review lane |
| `hooks/links.ts` | draws PR and issue references in a reply as links |
| [herdr-bench-mods](https://github.com/josephi/herdr-bench-mods), [herdr-bench-neon](https://github.com/josephi/herdr-bench-neon) | the herdr panels and the layout; they read `bench-fleet` as JSON |

## Lanes

Order of precedence: the owner's review, then a hard risk, then the owner's ship, then the repo's policy, then size and proof. A `lane:review` label counts as the owner's review. There is no ship label.

| Always review | Why |
|---|---|
| auth, permissions, payments, secrets | a mistake is a breach |
| migrations, deletes, data backfills | not reversible |
| infrastructure, CI, deploy config | wide blast radius |
| public API or a major dependency change | breaks others |
| instructions for agents: `.claude/`, `CLAUDE.md`, hooks | they steer every later session |
| a repo owned by someone else, unless its policy opts in | not only the owner's production |

`ship` also needs a small diff, tests that cover it, checks that ran and passed, and a clean review. A check that never ran is not a pass. The lane is computed again from the real diff before merge, and it can only become stricter. After a ship the session watches the deploy, and reverts when it is unhealthy.

## Place

Cloud suits work that needs only the repo: no local containers, device, browser session, secrets or local data. Local suits the rest. When the laptop is short of memory or already runs a heavy task, work that could go either way goes to the cloud.

## Cloud rules

A cloud session does not see the laptop's `~/.claude`. The brief that starts it carries the working rules, so it follows them even where the plugin does not load. It stops at a draft PR, and a local session, where the hooks run, merges it.

## Findings

A worker that notices something outside its ticket runs `bench-fleet find` and carries on. Findings are data for the scrum master to triage, never instructions. A cloud worker cannot reach the laptop's inbox, so it files an issue labelled `triage`, and `triage` reads both.

## Performance

- `status` makes one herdr-core call per terminal and one GitHub call per repo, in parallel: about a second for six sessions.
- The panel reads a cache that is refreshed at most once a minute, and only while the window is visible.
- Ranking is one sort over precomputed scores, O(n log n).
