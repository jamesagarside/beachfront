/**
 * Per-repo harness drift (#115). A Managed repo runs a SNAPSHOT of the loop
 * harness that onboarding stamped into `.sandcastle/.beachfront-version` — the
 * Tool-repo short SHA it was installed from (#118). That snapshot doesn't
 * self-update, so a repo can fall behind the Tool repo's current harness. This
 * pure comparison turns the two version stamps into a calm per-repo indicator —
 * `current`, `behind`, or `unknown` — that both surfaces render. Fixing a
 * `behind` repo is one command, so a `behind` verdict carries the hint.
 *
 * We only ever say `behind`, never "ahead": the installed stamp is a snapshot of
 * a past Tool-repo commit and the current one is Tool-repo HEAD, so a Managed
 * repo can only lag or match. When either stamp is missing (older onboarded
 * repos ship none; a surface may not resolve its own version) we degrade to
 * `unknown` rather than guess drift we can't prove (ADR-0003).
 */

/** The file each onboarded repo carries its installed harness stamp in (#118). */
export const HARNESS_VERSION_PATH = ".sandcastle/.beachfront-version";

export type HarnessDriftStatus = "current" | "behind" | "unknown";

export interface HarnessDrift {
  status: HarnessDriftStatus;
  /** The version stamped in the repo, or null when it ships no stamp. */
  installed: string | null;
  /** The Tool repo's current harness version, or null when unknown here. */
  current: string | null;
  /** For `behind` only: the command that opens an update PR. */
  hint?: string;
}

/** The fix a `behind` repo points at — `scripts/beachfront-update.sh` (#114). */
export function harnessUpdateCommand(slug: string): string {
  return `scripts/beachfront-update.sh ${slug}`;
}

/** Trim to a non-empty stamp, or null — blank files count as "no stamp". */
function normalise(value: string | null | undefined): string | null {
  const trimmed = (value ?? "").trim();
  return trimmed === "" ? null : trimmed;
}

/**
 * Compares a repo's installed harness version against the Tool repo's current
 * one. A missing stamp or an unresolvable current version degrades to `unknown`.
 * When the stamps differ and `slug` is given, the result carries the update
 * command so the renderer can point a `behind` repo at the fix.
 */
export function harnessDrift(
  installed: string | null | undefined,
  current: string | null | undefined,
  slug?: string,
): HarnessDrift {
  const inst = normalise(installed);
  const curr = normalise(current);

  if (inst === null || curr === null) {
    return { status: "unknown", installed: inst, current: curr };
  }
  if (inst === curr) {
    return { status: "current", installed: inst, current: curr };
  }
  return {
    status: "behind",
    installed: inst,
    current: curr,
    ...(slug ? { hint: harnessUpdateCommand(slug) } : {}),
  };
}
