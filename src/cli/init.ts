/**
 * `beachfront init [<owner>/<repo>]` — the Sandcastle-onboarding Linking
 * producer (ADR-0002, producer 3, "push" direction). Where `beachfront link`
 * runs *inside the Instance* and writes the Registry file with local `git`,
 * `init` runs *inside the onboarded repo* and opens the linking PR on the
 * **configured Instance** — a different repo it has no checkout of — entirely
 * through `gh`.
 *
 * The target Instance is read from configuration (`BEACHFRONT_INSTANCE`, wired
 * by `scripts/beachfront.mts`); the onboarded repo is either passed explicitly
 * or auto-detected from the current `gh` repo. The write mechanism mirrors the
 * UI producer (`src/link/openLink.ts`): branch from the Instance's default
 * head, add `repos/<owner>/<repo>.json`, open a PR back to that default branch.
 *
 * Documented assumption (ADR-0002): whoever runs onboarding already has `gh`
 * access to *both* the repo being linked and the target Instance repo — the
 * onboarded repo to read it, the Instance to open the PR. Beachfront brokers no
 * credentials of its own; it reuses the operator's existing `gh` login.
 *
 * The pure helpers (`parseRepoArg`, `registryPath`, `registryFileBody`,
 * `linkBranch`) are shared with `link.ts` so both producers write byte-identical
 * Registry files and deterministic, re-runnable branch names.
 */
import {
  LinkError,
  linkBranch,
  parseRepoArg,
  registryFileBody,
  registryPath,
} from "./link.ts";

/** A user-facing failure: a bad argument, a duplicate, or an inaccessible repo. */
export class InitError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "InitError";
  }
}

/**
 * The injected, side-effecting dependencies `init` needs. Everything reaches
 * the Instance through `run("gh", …)`; `encodeBase64` is injected because the
 * contents API wants base64 and the CLI runs under Node (`Buffer`), away from
 * the browser `btoa` the UI producer uses.
 */
export interface InitDeps {
  /** Run a command, returning its stdout. Throws on a non-zero exit. */
  run(command: string, args: string[]): string;
  /** Today's date as an ISO `yyyy-mm-dd` string. */
  today(): string;
  /** Encode UTF-8 text as base64 (the form GitHub's contents API expects). */
  encodeBase64(text: string): string;
  /** Emit a line of progress to the operator. */
  log(message: string): void;
}

export interface InitResult {
  owner: string;
  repo: string;
  instance: { owner: string; repo: string };
  path: string;
  branch: string;
  prUrl: string;
  linkedBy?: string;
}

/** Parse the configured Instance slug, framing failures as Instance config errors. */
function parseInstance(slug: string): { owner: string; repo: string } {
  try {
    return parseRepoArg(slug);
  } catch {
    throw new InitError(
      `Invalid configured Instance "${slug}". Set BEACHFRONT_INSTANCE to ` +
        `<owner>/<repo> (e.g. jamesagarside/beachfront).`,
    );
  }
}

/** Best-effort lookup of the operator's GitHub login for `linkedBy`. */
function resolveLogin(deps: InitDeps): string | undefined {
  try {
    const login = deps.run("gh", ["api", "user", "-q", ".login"]).trim();
    return login || undefined;
  } catch {
    return undefined;
  }
}

/**
 * True if `path` already exists on the Instance's default branch. A missing
 * file makes `gh api …/contents/<path>` exit non-zero (404); any other failure
 * (e.g. auth) also reads as "absent" here, so a genuinely broken token surfaces
 * later on the branch/PR write rather than as a false "already linked".
 */
function alreadyLinked(
  deps: InitDeps,
  instanceSlug: string,
  path: string,
): boolean {
  try {
    deps.run("gh", ["api", `repos/${instanceSlug}/contents/${path}`]);
    return true;
  } catch {
    return false;
  }
}

/**
 * Open the linking PR for `repoArg` onto the configured Instance and return the
 * PR URL. Validates access, refuses to link an Instance to itself or a repo
 * that is already linked, then writes the Registry file and opens the PR — all
 * on the Instance, via `gh`.
 */
export function initRepo(
  repoArg: string,
  instanceSlug: string,
  deps: InitDeps,
): InitResult {
  let owner: string;
  let repo: string;
  try {
    ({ owner, repo } = parseRepoArg(repoArg));
  } catch (err) {
    throw new InitError(
      err instanceof LinkError ? err.message : `Invalid repo "${repoArg}".`,
    );
  }
  const slug = `${owner}/${repo}`;
  const instance = parseInstance(instanceSlug);
  const instSlug = `${instance.owner}/${instance.repo}`;

  if (slug.toLowerCase() === instSlug.toLowerCase()) {
    throw new InitError(
      `An Instance cannot link itself (${slug}). Run init from the repo being ` +
        `onboarded, with BEACHFRONT_INSTANCE pointing at a different Instance.`,
    );
  }

  // Validate access to the repo being onboarded before touching the Instance.
  try {
    deps.run("gh", ["repo", "view", slug]);
  } catch {
    throw new InitError(
      `Cannot access ${slug} with your gh login. Check the name and that you ` +
        `have access.`,
    );
  }

  const path = registryPath(owner, repo);
  if (alreadyLinked(deps, instSlug, path)) {
    throw new InitError(`${slug} is already linked on ${instSlug} (${path}).`);
  }

  const linkedBy = resolveLogin(deps);
  const branch = linkBranch(owner, repo);
  const body = registryFileBody({
    owner,
    repo,
    linkedAt: deps.today(),
    linkedBy,
  });

  // Branch from the Instance's current default-branch head.
  const base = deps
    .run("gh", [
      "repo",
      "view",
      instSlug,
      "--json",
      "defaultBranchRef",
      "-q",
      ".defaultBranchRef.name",
    ])
    .trim();
  const sha = deps
    .run("gh", ["api", `repos/${instSlug}/git/ref/heads/${base}`, "-q", ".object.sha"])
    .trim();

  deps.log(`Linking ${slug} onto ${instSlug} — creating ${path} on ${branch}`);

  try {
    deps.run("gh", [
      "api",
      "--method",
      "POST",
      `repos/${instSlug}/git/refs`,
      "-f",
      `ref=refs/heads/${branch}`,
      "-f",
      `sha=${sha}`,
    ]);
  } catch {
    throw new InitError(
      `A link for ${slug} is already in progress on ${instSlug} ` +
        `(branch ${branch} exists). Finish or close that PR first.`,
    );
  }

  deps.run("gh", [
    "api",
    "--method",
    "PUT",
    `repos/${instSlug}/contents/${path}`,
    "-f",
    `message=Link ${slug}`,
    "-f",
    `content=${deps.encodeBase64(body)}`,
    "-f",
    `branch=${branch}`,
  ]);

  const prUrl = deps
    .run("gh", [
      "pr",
      "create",
      "--repo",
      instSlug,
      "--base",
      base,
      "--head",
      branch,
      "--title",
      `Link ${slug}`,
      "--body",
      `Adds the Registry file \`${path}\`, linking ${slug} to this Instance ` +
        `via Sandcastle onboarding (ADR-0002). Aggregation reads it as the ` +
        `Viewer's own token.`,
    ])
    .trim();

  return { owner, repo, instance, path, branch, prUrl, linkedBy };
}

/** Re-exported so the entry point can catch both producers' user errors. */
export { LinkError };
