import { Octokit } from "octokit";
import type { RepoRef } from "../config.ts";
import { type AgentRun, normalizeRunStatus, type RunStatus } from "../core/run.ts";
import {
  GitHubAuthError,
  GitHubRateLimitError,
  RATE_LIMIT_MESSAGE,
  isRateLimitError,
} from "./issues.ts";

/**
 * Fetches a Managed repo's recent GitHub Actions workflow runs — the Agent runs
 * a Viewer watches per repo (CONTEXT.md "Agent run") — browser → GitHub API, as
 * the Viewer's own token (ADR-0001). Reuses Octokit and the same calm auth-error
 * handling as {@link fetchOpenIssues} so the two reads behave alike.
 *
 * The {@link AgentRun} shape and {@link normalizeRunStatus} rule live in the
 * shared core (ADR-0010) so both surfaces collapse run state identically; they
 * are re-exported here for the web modules that already read them from this
 * fetcher.
 */
export { type AgentRun, normalizeRunStatus, type RunStatus };

export async function fetchAgentRuns(
  token: string,
  { owner, repo }: RepoRef,
  limit = 10,
): Promise<AgentRun[]> {
  const octokit = new Octokit({ auth: token });

  try {
    // A single bounded page is deliberate — unlike issues, runs arrive
    // newest-first and a Viewer only watches recent activity, so paginating
    // through a repo's whole run history would just spend rate limit.
    const res = await octokit.rest.actions.listWorkflowRunsForRepo({
      owner,
      repo,
      per_page: limit,
    });

    return res.data.workflow_runs.map((run) => ({
      id: run.id,
      name: run.name || run.display_title || "Agent run",
      status: normalizeRunStatus(run.status, run.conclusion),
      url: run.html_url,
      branch: run.head_branch ?? null,
      createdAt: run.created_at,
    }));
  } catch (err: unknown) {
    if (isRateLimitError(err)) {
      throw new GitHubRateLimitError(RATE_LIMIT_MESSAGE);
    }
    const status = (err as { status?: number }).status;
    if (status === 401 || status === 403) {
      throw new GitHubAuthError(
        "GitHub rejected that token for this repo. Check it hasn't expired and can read the repo.",
      );
    }
    throw err;
  }
}
