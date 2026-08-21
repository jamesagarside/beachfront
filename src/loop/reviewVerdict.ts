/**
 * Strict, fail-closed parsing of the independent review agent's verdict for the
 * auto-review loop gate (ADR-0012, issue #111).
 *
 * The auto-review workflow used to `grep 'VERDICT: (PASS|FAIL)'` over free-text
 * model output. That greps *prose*, so a prompt-injected review body could forge
 * the merge signal just by printing the magic string. This narrows the channel:
 * the review agent must emit exactly one fenced ```json object of a known shape,
 * and we validate it strictly. Anything else — no block, several blocks, invalid
 * JSON, a missing field, an out-of-enum verdict — is a FAIL. Reviewed content can
 * still steer the *prose*, but the workflow no longer reads the prose; it reads a
 * structured channel that only a well-formed `PASS` opens.
 */
import { z } from "zod";

/** The structured shape the review agent is instructed to emit. */
const verdictSchema = z.object({
  verdict: z.enum(["PASS", "FAIL"]),
  summary: z.string().min(1),
});

export interface ParsedVerdict {
  /** True only for a well-formed, unambiguous `PASS`. Everything else is false. */
  pass: boolean;
  /** Human-readable reason for the PR comment (the review's summary, or why we failed closed). */
  reason: string;
}

/** Matches fenced ```json ... ``` blocks; the `json` info string is required so we
 * read a channel the agent deliberately opened, not any incidental code fence. */
const jsonFence = /```json\s*\n([\s\S]*?)```/g;

/**
 * Parses the raw review output into a fail-closed verdict. Never throws — any
 * problem resolves to `{ pass: false, reason }` so a malformed or absent verdict
 * leaves the PR human-gated rather than merging it.
 */
export function parseReviewVerdict(raw: string): ParsedVerdict {
  const fenced = (raw ?? "").trim();
  if (fenced.length === 0) {
    return fail("Review produced no output.");
  }

  const blocks = [...fenced.matchAll(jsonFence)].map((m) => m[1].trim());
  if (blocks.length === 0) {
    return fail("Review output contained no ```json verdict block.");
  }
  if (blocks.length > 1) {
    return fail(
      `Review output contained ${blocks.length} json blocks; expected exactly one.`,
    );
  }

  let data: unknown;
  try {
    data = JSON.parse(blocks[0]);
  } catch {
    return fail("Verdict block was not valid JSON.");
  }

  const result = verdictSchema.safeParse(data);
  if (!result.success) {
    return fail(
      `Verdict block did not match the required schema: ${result.error.issues
        .map((i) => `${i.path.join(".") || "(root)"} ${i.message}`)
        .join("; ")}.`,
    );
  }

  return {
    pass: result.data.verdict === "PASS",
    reason: result.data.summary,
  };
}

function fail(reason: string): ParsedVerdict {
  return { pass: false, reason: `${reason} Failing closed — leaving for a human.` };
}
