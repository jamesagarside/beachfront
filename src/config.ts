/**
 * Instance configuration. `VITE_BEACHFRONT_INSTANCE_REPO` (build-time,
 * `owner/repo`) names the Instance repo itself — the target of link PRs. The
 * Pages deploy workflow sets it to the building repo; the Tool-repo default only
 * covers local dev, so an Instance built outside that workflow must set it or
 * link PRs would aim at the public upstream.
 */
export interface RepoRef {
  owner: string;
  repo: string;
}

/**
 * Dev-only fallback: the public Tool repo. A deployed Instance always sets
 * `VITE_BEACHFRONT_INSTANCE_REPO` to its own repo, so this default is only ever
 * used when running the app locally without that env var.
 */
const DEV_DEFAULT_REPO = "jamesagarside/beachfront";

export function parseRepoRef(slug: string): RepoRef {
  const [owner, repo] = slug.trim().split("/");
  if (!owner || !repo) {
    throw new Error(
      `Invalid repo "${slug}". Expected "owner/repo" (e.g. jamesagarside/beachfront).`,
    );
  }
  return { owner, repo };
}

export function instanceRepo(): RepoRef {
  const raw =
    (import.meta.env.VITE_BEACHFRONT_INSTANCE_REPO as string | undefined) ??
    DEV_DEFAULT_REPO;
  return parseRepoRef(raw);
}
