/**
 * The mission deck's one-line status summary (#81, ADR-0009).
 *
 * A deck shouldn't shout. This renders the per-role counts as a single calm
 * line — "5 ready for agent · 2 need triage" — and nothing more. The counts come
 * from the shared core's {@link buildRepoDeck} (#109, ADR-0010), the same
 * view-model the Kanban board and the MCP deck render from, so this line can
 * never drift from the board beside it: an issue with no single state role
 * (category-only, conflicting, or in a repo with no Mapping) is counted as
 * `untriaged`, exactly where the board places it. Zero-count roles drop out so
 * the line stays short, and a repo with only untriaged noise still reads
 * honestly. Coral is the brand's "needs a human" colour, so only the
 * human-facing buckets (untriaged, needs triage, ready for human) wear it;
 * ready-for-agent is tide teal ("in hand"); the rest stay neutral deep-sea.
 */
import { DECK_COLUMN_ORDER, type DeckColumnKey } from "../core/repoDeck.ts";

interface RoleStyle {
  /** Human-readable wording for the line. */
  word: string;
  /** Tailwind text colour token class for this role's badge. */
  tone: string;
}

const ROLE_STYLES: Record<string, RoleStyle> = {
  untriaged: { word: "untriaged", tone: "text-coral" },
  "needs-triage": { word: "needs triage", tone: "text-coral" },
  "ready-for-human": { word: "ready for human", tone: "text-coral" },
  "ready-for-agent": { word: "ready for agent", tone: "text-tide-teal" },
  "needs-info": { word: "needs info", tone: "text-deep-sea/70" },
  wontfix: { word: "wontfix", tone: "text-driftwood" },
};

export function StatusCounts({
  counts,
}: {
  counts: Record<DeckColumnKey, number>;
}) {
  const shown = DECK_COLUMN_ORDER.map((role) => ({
    role,
    count: counts[role],
  })).filter(({ count }) => count > 0);

  if (shown.length === 0) {
    return <p className="text-sm text-deep-sea/60">all calm</p>;
  }

  return (
    <p className="flex flex-wrap items-baseline gap-x-2 gap-y-1 text-sm text-deep-sea/70">
      {shown.map(({ role, count }, index) => {
        const style = ROLE_STYLES[role] ?? {
          word: role,
          tone: "text-deep-sea/70",
        };
        return (
          <span key={role} className={style.tone}>
            {index > 0 && (
              <span className="mr-2 text-deep-sea/30" aria-hidden="true">
                ·
              </span>
            )}
            {count} {style.word}
          </span>
        );
      })}
    </p>
  );
}
