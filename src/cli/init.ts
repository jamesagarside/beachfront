/**
 * `beachfront init` — the first onboarding step (brief requirement 2a): scaffold
 * an autonomous Sandcastle loop into the target repo by wrapping the official
 * `sandcastle init` (ADR-0006). It writes `.sandcastle/` — the run config plus the
 * chosen orchestration template — so a later step (#23) can open the linking PR.
 *
 * The scaffold choices mirror the guided onboarder (`scripts/beachfront-onboard.sh`)
 * so the terminal and shell paths produce the same loop: a `simple-loop` template
 * driven by `claude-code` in a `docker` sandbox against `github-issues`. Image
 * building and dependency installs are deferred — this step just lays down files.
 *
 * All side effects (filesystem probes, running the CLI) are injected via
 * {@link InitDeps} so the orchestration is unit-testable without shelling out;
 * `scripts/beachfront.mts` wires the real Node implementations.
 */

/** A user-facing failure: the scaffold did not complete. */
export class InitError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "InitError";
  }
}

/** The injected, side-effecting dependencies the init orchestration needs. */
export interface InitDeps {
  /** True if a path already exists in the target repo's working tree. */
  exists(path: string): boolean;
  /** Run a command, returning its stdout. Throws on a non-zero exit. */
  run(command: string, args: string[]): string;
  /** Emit a line of progress to the operator. */
  log(message: string): void;
}

export interface InitResult {
  /** True when this call wrote the scaffold; false when it was already present. */
  scaffolded: boolean;
  /** The directory the scaffold lives in. */
  path: string;
}

/**
 * The canonical arguments to `npx` that scaffold Beachfront's Sandcastle loop.
 * Pinned to `@latest` so the Sandcastle mechanics stay current, and kept in step
 * with `scripts/beachfront-onboard.sh` so both onboarding paths produce one loop.
 */
export const SANDCASTLE_INIT_ARGS = [
  "-y",
  "@ai-hero/sandcastle@latest",
  "init",
  "--template",
  "simple-loop",
  "--agent",
  "claude-code",
  "--sandbox",
  "docker",
  "--issue-tracker",
  "github-issues",
  "--create-label",
  "false",
  "--build-image",
  "false",
  "--install-template-deps",
  "false",
];

/** The scaffold's config entry point — its presence means the loop is laid down. */
const CONFIG_FILE = ".sandcastle/main.mts";

/**
 * Scaffold the Sandcastle loop into the current repo. Idempotent: if `.sandcastle`
 * is already present the call is a no-op, so re-running is always safe.
 */
export function initSandcastle(deps: InitDeps): InitResult {
  if (deps.exists(CONFIG_FILE)) {
    deps.log(`.sandcastle already present — nothing to scaffold (safe to re-run).`);
    return { scaffolded: false, path: ".sandcastle" };
  }

  deps.log("Scaffolding the Sandcastle loop (simple-loop / claude-code / docker)…");
  deps.run("npx", SANDCASTLE_INIT_ARGS);

  if (!deps.exists(CONFIG_FILE)) {
    throw new InitError(
      `sandcastle init ran but ${CONFIG_FILE} is missing — the scaffold did not complete.`,
    );
  }

  return { scaffolded: true, path: ".sandcastle" };
}
