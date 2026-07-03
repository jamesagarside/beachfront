# Actions-native loop harness distribution: one pinned caller + a central reusable workflow

## Status

accepted

## Context

Beachfront onboards a "loop harness" into each Managed repo: the autonomous
Sandcastle loop (`sandcastle.yml`, ADR-0006) plus the auto-merge / auto-review /
auto-update workflows (ADR-0007, ADR-0012). Today the onboarder **copies these
workflow files** into the repo (`beachfront-onboard.sh`), and ADR-0005 distributes
the app itself as a template with an upstream-sync PR. Both leave every Managed repo
carrying its own *copy* of the harness, which drifts the moment the Tool repo's
workflows change. There is no version boundary and no single point of update.

Two distribution axes exist and must not be conflated:

- **app → Instance** (ADR-0005): the Beachfront SPA/plugin is copied into an Instance
  via "Use this template" + a sync PR. Governed there; unchanged here.
- **harness → Managed repo** (this ADR): the four Actions workflows that make a repo an
  autonomous agent. This is the axis with the drift and update problem.

The tempting "fix" is to stop shipping files at all and run the loop on Beachfront-owned
compute — a **hosted loop**. Grilling that surfaced why it is wrong for this project:

- **"Stores no credentials"** (ADR-0010, CONTEXT.md) — a hosted loop must hold each
  repo's Claude and GitHub credentials to run on their behalf. Beachfront deliberately
  holds none.
- **"Not an orchestrator"** — CONTEXT.md: "orchestration lives in each repo's Sandcastle";
  the avoided words are *dashboard, control centre, orchestrator*. A hosted loop makes
  Beachfront exactly the orchestrator it refuses to be.
- **Agent runs *are* the repo's own Actions runs** (ADR-0006): Beachfront's whole view is
  "Actions workflow runs in each Managed repo." Move execution off Actions and there is
  nothing native to observe.
- **Unbounded server-side compute** cost and liability for someone else's repo.

But going Actions-native has a floor: **GitHub Actions only runs workflows physically
present in a repo's default branch.** A Managed repo cannot have *zero* harness files. A
GitHub App can make *installation* one click, but it cannot *replace* the running file
without itself becoming the rejected hosted runner.

## Decision

Distribute the loop harness to a Managed repo as **a single, immutable-pinned caller
workflow that `uses:` a reusable workflow published from the Tool repo** — not as copied
files, and not on external compute.

1. **Reject the hosted loop; stay Actions-native.** The loop runs as the Managed repo's
   own GitHub Actions, on the Viewer's/​repo's own token and compute, exactly as ADR-0006
   describes. Beachfront publishes the *logic*, never runs it.

2. **One workflow file is the floor.** Each harness workflow becomes a thin **caller** in
   the Managed repo (`.github/workflows/sandcastle.yml`, etc.) that carries only the
   `on:` triggers, `permissions`, `secrets: inherit`, and a `jobs.*.uses:` line pointing
   at the Tool repo's reusable workflow. All the body — checkout, sandbox build, loop run,
   App-token PR-opener — lives once in the reusable workflow (`workflow_call`) in the Tool
   repo. Triggers must stay in the caller because a reusable workflow only runs on
   `workflow_call`; event context (`issues`, `push`, `schedule`) reaches the body through
   the caller.

3. **Immutable pin, never `@main`.** The caller pins the reusable workflow to a released,
   immutable ref (a tag/SHA), e.g. `uses: owner/tool@v1.2.0`. `@main` auto-follow is
   rejected: it would silently change what every Managed repo runs the instant the Tool
   repo's `main` moves — supply-chain coupling across every consumer at once. Pinning
   preserves **ADR-0007's invariant** that any change to what runs in `.github/workflows/**`
   is a gated, CI'd, human-reviewable PR *in the Managed repo*. Adoption becomes a
   deliberate **version bump**, not a silent follow.

4. **App-driven auto-bump replaces manual editing.** A repo behind the current release is
   brought current by the Beachfront App opening a **one-line pin-bump PR** (bump `@vX` →
   `@vY`) against the Managed repo — which is itself a gated, reviewable `.github/workflows`
   change under ADR-0007. This keeps drift near-zero without hand-editing files and without
   `@main`'s silent coupling. (Implementation detail lives in the sibling slices #127/#129.)

## Consequences

- **Drift collapses to a single number** — a repo's harness version is the pinned ref, and
  "N behind" is a tag comparison (pairs with the drift indicator, #115, and a harness
  changelog/releases, #116; releases become the natural version boundary).
- **The Tool repo becomes the single source of harness logic.** Fixing a loop bug is one
  PR + release in the Tool repo, adopted per-repo as a pin bump — instead of re-copying
  files into every Managed repo.
- **Behaviour is unchanged** — ADR-0006's loop and ADR-0007/0012's gates work exactly as
  today; only *delivery* changes (copied files → pinned caller + central reusable body).
  The App-token PR-opener (ADR-0007) still mints **inside** the reusable run, so opened PRs
  still trigger CI, and the clean-host-tree precondition (ADR-0011) still holds in the body.
- **This axis is distinct from ADR-0005.** ADR-0005 governs app → Instance and already
  anticipated "switch to a published Action/package if updates make sync painful" — this
  ADR is that switch, but only for the harness workflows, not the SPA/plugin code.
- **Annotates ADR-0006 and ADR-0007** where they describe the four separately-installed
  workflows: those workflows are unchanged in behaviour but are now *delivered* as pinned
  callers over a central reusable workflow, rather than copied bodies.
- **A young-feature bet, small and bounded**: cross-repo `workflow_call` from a private
  Managed repo to a public Tool-repo reusable workflow (with `secrets: inherit`) is proven
  on a thin slice first (the tracer bullet, #125) before the remaining gate workflows are
  ported.
- **The floor is honest**: one caller file per harness workflow must exist in the repo. The
  App can bump it but cannot delete it — the deliberate cost of staying Actions-native
  instead of becoming a hosted runner.
