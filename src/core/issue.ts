/**
 * The shared issue domain (ADR-0010, #106): the render-agnostic shapes both
 * surfaces stand on. An {@link Issue} is one open GitHub issue reduced to what
 * Beachfront reasons about — number, title, labels, age, and the cheap comment
 * proxy for reporter activity — with no dependency on how it was fetched. The
 * web surface's Octokit fetcher and the MCP plugin's local-`gh` reader each
 * produce this same shape, so the aggregation and view builders that consume it
 * live once in the core and can't drift between surfaces.
 */
import type { RepoRef } from "../config.ts";
import type { TriageMapping } from "../triage/mapping.ts";

export interface IssueLabel {
  name: string;
  color: string;
}

export interface Issue {
  number: number;
  title: string;
  url: string;
  labels: IssueLabel[];
  createdAt: string;
  /** Comment count — the cheap proxy for reporter activity on `needs-info`. */
  comments: number;
}

/** One Registry repo, the open issues that loaded for it, and its Mapping. */
export interface RepoIssues {
  repo: RepoRef;
  issues: Issue[];
  /** The repo's triage Mapping, or null when it ships no contract (ADR-0003). */
  mapping: TriageMapping | null;
}
