# Hand an issue to a coding agent

From a Managed repo's issue in Beachfront, the Viewer can hand the issue to an
autonomous coding agent without leaving Beachfront. The primary path assigns the
issue to **GitHub's Copilot coding agent** (`copilot-swe-agent`). Copilot then
opens a pull request asynchronously; the resulting Agent run and PR surface in the
per-repo agent overlay (#66).

This is the low-infrastructure "send to an agent" path (#61, #71): no Claude
hosting and no Worker. It reuses the same Viewer-token write model Beachfront
already uses for triage edits (#17) — fire-and-forget (assign → PR), the same
shape as a Sandcastle Agent run.

## Token requirements

The **Hand to agent** button uses the Viewer's **own token** — the same token
already loaded for in-app editing. For the assignment to succeed:

- It must be a **user PAT, not a GitHub App token.** Copilot is billed per user,
  so the assignment API rejects App tokens.
  - **Classic PAT:** `repo` scope.
  - **Fine-grained PAT:** Actions, Contents, Issues, and Pull requests = **Write**.
- The token's owner must have **Copilot with the coding agent enabled** for both
  their account and the target repository.

When the coding agent is unavailable for the repo/user, Copilot simply doesn't
appear among the repo's assignable actors. Beachfront detects this and shows a
calm "isn't available — enable Copilot's coding agent, then try again" note
rather than an error.

## Mechanism

Assignment goes through GraphQL (a user PAT), in two steps:

1. Query the repository's `suggestedActors(capabilities: [CAN_BE_ASSIGNED])` for
   the issue node id and the list of assignable actors. If no actor with login
   `copilot-swe-agent` (or `Copilot`) is present, the coding agent is unavailable.
2. Call `replaceActorsForAssignable` with the issue node id and the Copilot bot's
   actor id to assign it.

A `401`/`403` from either step is surfaced as a token-requirements message (most
often an App token was used, or the token lacks write scope).

See `src/github/assignAgent.ts` for the implementation and
`src/github/assignAgent.test.ts` for the covered cases.
