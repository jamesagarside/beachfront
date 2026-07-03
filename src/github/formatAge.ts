/**
 * Human-readable relative age for an ISO timestamp — "today", "5 days ago",
 * "2 months ago". Shared by the run and issue surfaces (AgentRuns, the metrics
 * panel, the attention queue, the ready-for-agent pool), so it lives on its own
 * rather than beside any one of them.
 */
export function formatAge(iso: string, now: Date = new Date()): string {
  const ms = now.getTime() - new Date(iso).getTime();
  const day = 86_400_000;
  const days = Math.floor(ms / day);
  if (days <= 0) return "today";
  if (days === 1) return "yesterday";
  if (days < 30) return `${days} days ago`;
  const months = Math.floor(days / 30);
  if (months < 12) return `${months} month${months === 1 ? "" : "s"} ago`;
  const years = Math.floor(days / 365);
  return `${years} year${years === 1 ? "" : "s"} ago`;
}
