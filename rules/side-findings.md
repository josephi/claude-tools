---
description: Report bugs and improvements outside the current task to the scrum master instead of fixing them here
---

# Side findings

While you work you will notice things that are not part of the task: a bug, a slow query, a missing test, a risky default.

1. Do not fix it in this branch, and do not stop to discuss it.
2. File it in one line and carry on:
   `bench-fleet find "<title>" --kind bug|improvement|debt|security|question --detail "<file:line, what is wrong, why it matters>"`
3. In a cloud session, search the open issues and then file one with the label `triage` through `gh api`. A security problem goes in your final report instead, never in a public issue.

The scrum master sorts the inbox. If the finding blocks your task, it is not a side finding: report it with `bench-fleet report`.
