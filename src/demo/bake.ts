/**
 * The demo bake (#26, ADR-0001). Demo mode ships a *baked* snapshot of the
 * Instance's public Registry repos so the token-less public site has something
 * real to render (see {@link file://./demo.ts}). This module is the producer of
 * that snapshot: given the Registry and a set of injected GitHub readers, it
 * assembles the {@link DemoData} shape {@link file://./demo.ts} consumes.
 *
 * ADR-0001 is absolute: **no private data is ever baked.** A private repo in the
 * Registry is skipped entirely — visibility is checked per repo and only public
 * repos reach the snapshot. The logic here is pure and side-effect-free (the
 * real Octokit reads and `fs`/`git` writes live in `scripts/beachfront-bake.mts`),
 * so the public-only rule is unit-testable without touching the network.
 */
import type { RepoRef } from "../config.ts";
import type { Issue } from "../core/issue.ts";

/**
 * One Actions run in the baked snapshot. Stored as GitHub's *raw* status +
 * conclusion pair (not the collapsed {@link file://../core/run.ts} status), so
 * the demo loader runs it through the same `normalizeRunStatus` the live fetch
 * uses and the two classify identically.
 */
export interface DemoRun {
  id: number;
  name: string;
  status: string;
  conclusion: string | null;
  url: string;
  branch: string | null;
  createdAt: string;
}

/** One public Registry repo's baked issues, runs, and triage contract. */
export interface DemoRepo {
  owner: string;
  repo: string;
  issues: Issue[];
  runs: DemoRun[];
  /** The repo's `triage-labels.md` contents, or null if it ships none. */
  triageLabels: string | null;
}

export interface DemoData {
  /** ISO timestamp the snapshot was baked — shown in the demo indicator. */
  bakedAt: string;
  repos: DemoRepo[];
}

/**
 * The GitHub reads the bake needs, injected so the orchestration stays pure.
 * `isPublic` is the private-data gate (ADR-0001): a repo that isn't public — or
 * whose visibility can't be read — never has its issues or runs fetched.
 */
export interface BakeDeps {
  /** True only if the repo is public and safe to bake. */
  isPublic: (repo: RepoRef) => Promise<boolean>;
  fetchIssues: (repo: RepoRef) => Promise<Issue[]>;
  fetchRuns: (repo: RepoRef) => Promise<DemoRun[]>;
  /** The repo's `docs/agents/triage-labels.md`, or null when it ships none. */
  fetchTriageLabels: (repo: RepoRef) => Promise<string | null>;
  /** Current time as an ISO string, injected so tests are deterministic. */
  now: () => string;
}

/**
 * Bakes the demo snapshot for a Registry. Private repos are dropped before any
 * of their data is read, so the resulting JSON — which is served world-readable
 * from Pages — can only ever contain public-repo state (ADR-0001). Repo order
 * follows the Registry; each public repo's three reads run concurrently.
 */
export async function bakeDemoData(
  repos: RepoRef[],
  deps: BakeDeps,
): Promise<DemoData> {
  const baked: DemoRepo[] = [];
  for (const ref of repos) {
    if (!(await deps.isPublic(ref))) continue;
    const [issues, runs, triageLabels] = await Promise.all([
      deps.fetchIssues(ref),
      deps.fetchRuns(ref),
      deps.fetchTriageLabels(ref),
    ]);
    baked.push({
      owner: ref.owner,
      repo: ref.repo,
      issues,
      runs,
      triageLabels,
    });
  }
  return { bakedAt: deps.now(), repos: baked };
}
