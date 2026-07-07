import { useQueries } from "@tanstack/react-query";
import type { RepoRef } from "../config.ts";
import type { EstateDataSource } from "../core/dataSource.ts";
import type { Estate, RepoEstate } from "../core/estate.ts";
import type { Issue } from "../core/issue.ts";
import type { AgentRun } from "../core/run.ts";
import { buildShoreline, type Shoreline } from "../core/shoreline.ts";
import type { TriageMapping } from "../triage/mapping.ts";
import { webDataSource } from "./webDataSource.ts";

export interface ShorelineResult {
  /** The cross-repo Shoreline view-model, built from the core (ADR-0010, #85). */
  shoreline: Shoreline;
  /** True while at least one repo's fetch is still in flight. */
  isPending: boolean;
}

/**
 * The Shoreline home's single fetching seam (#108, ADR-0010). It fans the
 * per-repo reads out through an injected {@link EstateDataSource} — the web
 * surface supplies {@link webDataSource} in production — assembles the results
 * into an {@link Estate}, and returns the shared-core {@link buildShoreline}
 * view-model. Because both surfaces now render from that one builder, the MCP
 * estate view and the web Shoreline cannot drift.
 *
 * The per-repo queries keep the exact keys the earlier hooks used
 * (`["issues" | "triage-mapping" | "runs", owner, repo]`), so demo mode's seeded
 * cache still resolves them with no token (ADR-0001): the queries stay disabled
 * without a token and read the baked snapshot instead of fetching. A repo whose
 * issues can't be read is `skipped` rather than failing the shore; a missing
 * Mapping degrades to `null` and unreadable runs to `[]`, mirroring
 * {@link aggregateEstate}'s calm resilience (ADR-0003).
 */
export function useShoreline(
  token: string | null,
  repos: RepoRef[],
  source: EstateDataSource = webDataSource(token ?? "", repos),
): ShorelineResult {
  return useQueries({
    queries: repos.flatMap((repo) => [
      {
        queryKey: ["issues", repo.owner, repo.repo],
        queryFn: () => source.fetchOpenIssues(repo),
        enabled: Boolean(token),
      },
      {
        queryKey: ["triage-mapping", repo.owner, repo.repo],
        queryFn: () => source.fetchTriageMapping(repo),
        enabled: Boolean(token),
      },
      {
        queryKey: ["runs", repo.owner, repo.repo],
        queryFn: () => source.fetchAgentRuns(repo),
        enabled: Boolean(token),
      },
    ]),
    combine: (results): ShorelineResult => {
      const loaded: RepoEstate[] = [];
      const skipped: RepoRef[] = [];
      let isPending = false;

      repos.forEach((repo, i) => {
        const issuesResult = results[i * 3];
        const mappingResult = results[i * 3 + 1];
        const runsResult = results[i * 3 + 2];

        if (issuesResult.isSuccess) {
          loaded.push({
            repo,
            issues: issuesResult.data as Issue[],
            mapping: mappingResult.isSuccess
              ? (mappingResult.data as TriageMapping | null)
              : null,
            runs: runsResult.isSuccess ? (runsResult.data as AgentRun[]) : [],
          });
        } else if (issuesResult.isError) {
          skipped.push(repo);
        } else {
          isPending = true;
        }
      });

      const estate: Estate = { repos: loaded, skipped };
      return { shoreline: buildShoreline(estate), isPending };
    },
  });
}
