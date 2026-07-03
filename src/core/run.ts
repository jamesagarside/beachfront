/**
 * The shared Agent-run domain (ADR-0010, #106): the render-agnostic shape of an
 * Agent run (a GitHub Actions workflow run a Viewer watches per repo, CONTEXT.md)
 * plus the single rule that collapses GitHub's two-field run state into it. Both
 * surfaces reduce their raw source — the web's Octokit reads and the MCP plugin's
 * `gh run list` — through {@link normalizeRunStatus}, so what counts as a success
 * or a failure is decided in exactly one place and the surfaces can't diverge.
 */
export type RunStatus = "queued" | "running" | "succeeded" | "failed";

export interface AgentRun {
  id: number;
  /** Workflow name, falling back to the run's display title. */
  name: string;
  status: RunStatus;
  url: string;
  branch: string | null;
  createdAt: string;
}

/**
 * Collapses GitHub's two-field run state (status + conclusion) into the four
 * states a Viewer cares about. A completed run is succeeded only on a clean
 * success; every other conclusion (failure, cancelled, timed out) reads as
 * failed so nothing broken hides behind a green light.
 *
 * Shared by both surfaces — the web's Octokit reads and the MCP plugin's local
 * `gh run list` report the same status/conclusion pair — so the two collapse run
 * state identically and never disagree on what counts as a success.
 */
export function normalizeRunStatus(
  status: string | null,
  conclusion: string | null,
): RunStatus {
  if (status === "completed") {
    return conclusion === "success" ? "succeeded" : "failed";
  }
  if (status === "in_progress") return "running";
  return "queued";
}
