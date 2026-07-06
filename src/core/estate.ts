/**
 * Estate aggregation (#85): the data-source-agnostic gather step that both
 * surfaces run before rendering. It walks the Registry through an
 * {@link EstateDataSource}, pulling each repo's open issues, triage Mapping, and
 * Agent runs, and assembles them into an {@link Estate} the Shoreline and
 * per-repo deck builders render from.
 *
 * Resilience follows the brand: a repo whose issues can't be read (private /
 * inaccessible) is `skipped` rather than failing the whole estate (ADR-0001);
 * a missing Mapping degrades to `null` and missing runs to `[]` so the rest of
 * the repo still renders (ADR-0003). Repos load concurrently.
 */
import type { RepoRef } from "../config.ts";
import type { Issue } from "./issue.ts";
import type { AgentRun } from "./run.ts";
import type { TriageMapping } from "../triage/mapping.ts";
import type { EstateDataSource } from "./dataSource.ts";

/** One Managed repo with everything the views need, fully resolved. */
export interface RepoEstate {
  repo: RepoRef;
  issues: Issue[];
  /** The repo's triage Mapping, or null when it ships no contract (#6). */
  mapping: TriageMapping | null;
  runs: AgentRun[];
  /**
   * The harness version stamped in the repo (#115), or null when it ships no
   * stamp or the source can't read it — compared against the estate's
   * {@link Estate.currentHarnessVersion} to compute drift.
   */
  harnessVersion: string | null;
}

export interface Estate {
  /** Repos that loaded, in Registry order. */
  repos: RepoEstate[];
  /** Repos whose issues couldn't be read — inaccessible — and were skipped. */
  skipped: RepoRef[];
  /**
   * The Tool repo's current harness version this surface runs against (#115),
   * or null when it can't be resolved — every repo's drift then reads `unknown`.
   */
  currentHarnessVersion: string | null;
}

type RepoResult =
  | { kind: "loaded"; estate: RepoEstate }
  | { kind: "skipped"; repo: RepoRef };

async function aggregateRepo(
  source: EstateDataSource,
  repo: RepoRef,
): Promise<RepoResult> {
  let issues: Issue[];
  try {
    issues = await source.fetchOpenIssues(repo);
  } catch {
    return { kind: "skipped", repo };
  }

  // Mapping, runs, and the harness stamp are best-effort: a failure leaves the
  // repo's issues visible, just with reduced fidelity rather than dropping the
  // whole repo. A source that doesn't read the harness stamp leaves it null, so
  // drift degrades to `unknown` (ADR-0003).
  const [mapping, runs, harnessVersion] = await Promise.all([
    source.fetchTriageMapping(repo).catch(() => null),
    source.fetchAgentRuns(repo).catch((): AgentRun[] => []),
    (source.fetchHarnessVersion?.(repo) ?? Promise.resolve(null)).catch(
      () => null,
    ),
  ]);

  return {
    kind: "loaded",
    estate: { repo, issues, mapping, runs, harnessVersion },
  };
}

/**
 * Aggregates the whole estate from a data source. Loaded repos keep the source's
 * `listRepos` order; inaccessible repos are reported in `skipped`.
 */
export async function aggregateEstate(
  source: EstateDataSource,
): Promise<Estate> {
  const repos = await source.listRepos();
  const [results, currentHarnessVersion] = await Promise.all([
    Promise.all(repos.map((repo) => aggregateRepo(source, repo))),
    (source.currentHarnessVersion?.() ?? Promise.resolve(null)).catch(
      () => null,
    ),
  ]);

  const loaded: RepoEstate[] = [];
  const skipped: RepoRef[] = [];
  for (const result of results) {
    if (result.kind === "loaded") loaded.push(result.estate);
    else skipped.push(result.repo);
  }

  return { repos: loaded, skipped, currentHarnessVersion };
}
