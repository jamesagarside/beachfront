import type { Shoreline } from "../core/shoreline.ts";

/**
 * The calm tide-line summary sentence in the brand voice — "9 of 12 repos calm ·
 * 3 need you", or "12 repos · all calm" when nothing needs a human. Empty shore
 * reads plainly. It reads the shared-core {@link Shoreline} (#108) so the
 * sentence counts exactly what the estate view-model counts; coral is reserved
 * for the "need you" clause at the render site (docs/brand.md) — this returns
 * only the text.
 */
export function tideLineText(shoreline: Shoreline): string {
  const total = shoreline.repos.length;
  if (total === 0) return "No repos linked yet.";

  const needsYou = shoreline.repos.filter((r) => r.attentionCount > 0).length;
  const calm = total - needsYou;
  const repoWord = total === 1 ? "repo" : "repos";

  if (needsYou === 0) return `${total} ${repoWord} · all calm`;
  return `${calm} of ${total} ${repoWord} calm · ${needsYou} need you`;
}
