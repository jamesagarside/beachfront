# Task

You are running a **single named Skill on demand** for Beachfront (ADR-0004) — not
the autonomous backlog loop. A Viewer asked for exactly one skill on exactly one
issue; do that and nothing more.

- **Skill to run:** !`echo "$SKILL"`
- **Issue to run it against:** #!`echo "$ISSUE"` of this repository
- **Correlation id:** !`echo "$CORRELATION_ID"`

The correlation id is stamped into the branch name and PR title by the workflow —
you do **not** need to touch branches, pushes, or PRs. Just run the skill and commit.

## The issue

!`gh issue view "$ISSUE" --json number,title,body,labels,comments --jq '{number, title, body, labels: [.labels[].name], comments: [.comments[].body]}'`

## What to do

1. Invoke the `!`echo "$SKILL"`` skill against issue #!`echo "$ISSUE"`. Skills are
   Claude Code slash commands (Matt Pocock's engineering skills — see `docs/agents/`).
   Run the one named above and follow its instructions for this issue.
2. If the skill changes files, **commit** them. Do not push and do not open a PR —
   the workflow opens the PR (stamped with the correlation id) after you finish.
3. If the skill only needs to comment on or relabel the issue (e.g. `triage`), let
   it act via `gh` as it normally would; a commit is only needed when files change.

## Rules

- Run **only** the one named skill against the **one** named issue. Do not pick up
  other work.
- Do not invent a skill: if the named skill does not exist in this repo, leave a
  short comment on the issue saying so and stop.
