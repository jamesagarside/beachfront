import { useState } from "react";
import type { RepoRef } from "../config.ts";
import { classify } from "../triage/classify.ts";
import {
  CANONICAL_STATE_ROLES,
  type TriageMapping,
  type TriageStateRole,
} from "../triage/mapping.ts";
import { postIssueComment, setIssueStateRole } from "./editIssue.ts";
import type { Issue } from "./issues.ts";

/**
 * In-place triage editing for one issue on the per-repo deck (#17, #110). The
 * Viewer changes the issue's canonical state role (which writes the repo's
 * mapped labels through the shared reconcile) and can post a comment — both as
 * the Viewer's own token (ADR-0001/0004). It is only ever rendered for a
 * write-capable Viewer (the deck gates on the repo capability probe and hides it
 * entirely for read-only tokens and demo mode), so there is no read-only branch
 * here. A repo with no triage Mapping can't offer role editing (we can't name
 * the labels), but comments still work.
 *
 * When a role change lands, {@link onRoleApplied} carries the issue's new label
 * set up to the board so it can re-bucket the card without a full reload.
 */
type Phase =
  | { kind: "idle" }
  | { kind: "saving" }
  | { kind: "saved"; message: string }
  | { kind: "error"; message: string };

export function IssueTriageEditor({
  token,
  repo,
  issue,
  mapping,
  onRoleApplied,
}: {
  token: string;
  repo: RepoRef;
  issue: Issue;
  mapping: TriageMapping | null;
  onRoleApplied?: (nextLabels: string[]) => void;
}) {
  const current = mapping
    ? classify(
        issue.labels.map((label) => label.name),
        mapping,
      ).stateRole
    : null;

  const [labels, setLabels] = useState(issue.labels.map((label) => label.name));
  const [role, setRole] = useState<TriageStateRole>(
    current ?? CANONICAL_STATE_ROLES[0],
  );
  const [comment, setComment] = useState("");
  const [phase, setPhase] = useState<Phase>({ kind: "idle" });

  async function applyRole() {
    if (!mapping) return;
    setPhase({ kind: "saving" });
    try {
      const next = await setIssueStateRole(
        token,
        repo,
        issue.number,
        labels,
        mapping,
        role,
      );
      setLabels(next);
      onRoleApplied?.(next);
      setPhase({ kind: "saved", message: `Triage role set to ${role}.` });
    } catch (err: unknown) {
      setPhase({
        kind: "error",
        message:
          err instanceof Error ? err.message : "Couldn't update the role.",
      });
    }
  }

  async function submitComment() {
    const body = comment.trim();
    if (!body) return;
    setPhase({ kind: "saving" });
    try {
      await postIssueComment(token, repo, issue.number, body);
      setComment("");
      setPhase({ kind: "saved", message: "Comment posted." });
    } catch (err: unknown) {
      setPhase({
        kind: "error",
        message:
          err instanceof Error ? err.message : "Couldn't post the comment.",
      });
    }
  }

  const busy = phase.kind === "saving";

  return (
    <div className="mt-2 flex w-full flex-col gap-2 text-left">
      {mapping && (
        <div className="flex flex-wrap items-end gap-2">
          <label
            htmlFor={`role-${issue.number}`}
            className="text-xs text-deep-sea/70"
          >
            Triage role
          </label>
          <select
            id={`role-${issue.number}`}
            value={role}
            onChange={(e) => setRole(e.target.value as TriageStateRole)}
            className="rounded border border-deep-sea/30 bg-white/60 px-2 py-1 text-xs text-deep-sea"
          >
            {CANONICAL_STATE_ROLES.map((r) => (
              <option key={r} value={r}>
                {r}
              </option>
            ))}
          </select>
          <button
            type="button"
            disabled={busy}
            onClick={applyRole}
            className="rounded bg-tide-teal px-3 py-1 text-xs text-white disabled:opacity-60"
          >
            Set role
          </button>
        </div>
      )}

      <div className="flex flex-col gap-1">
        <label
          htmlFor={`comment-${issue.number}`}
          className="text-xs text-deep-sea/70"
        >
          Comment
        </label>
        <textarea
          id={`comment-${issue.number}`}
          value={comment}
          onChange={(e) => setComment(e.target.value)}
          rows={2}
          className="rounded border border-deep-sea/30 bg-white/60 px-2 py-1 text-xs text-deep-sea"
        />
        <button
          type="button"
          disabled={busy || comment.trim() === ""}
          onClick={submitComment}
          className="self-start rounded bg-tide-teal px-3 py-1 text-xs text-white disabled:opacity-60"
        >
          Comment
        </button>
      </div>

      {phase.kind === "saved" && (
        <p role="status" className="text-xs text-tide-teal">
          {phase.message}
        </p>
      )}
      {phase.kind === "error" && (
        <p role="alert" className="text-xs text-coral">
          {phase.message}
        </p>
      )}
    </div>
  );
}
