#!/usr/bin/env -S npx tsx
/**
 * Entry point for the `beachfront` CLI. Wires the real Node side effects
 * (`fs`, `git`, `gh`) into the testable orchestration in `src/cli/link.ts`.
 *
 * Like `.sandcastle/main.mts`, this is run via tsx and lives outside the app
 * tsconfig so it needs no @types/node in the typechecked SPA build.
 *
 * Run via `npm run beachfront -- link <owner>/<repo>` (or, when installed on the
 * PATH, `beachfront link <owner>/<repo>`).
 */
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { LinkError, type LinkDeps, runCli } from "../src/cli/link.ts";
import { InitError, type InitDeps, initRepo } from "../src/cli/init.ts";

const run = (command: string, args: string[]) =>
  execFileSync(command, args, { encoding: "utf8" });

const deps: LinkDeps = {
  exists: (path) => existsSync(path),
  mkdirp: (path) => mkdirSync(path, { recursive: true }),
  writeFile: (path, content) => writeFileSync(path, content),
  run,
  today: () => new Date().toISOString().slice(0, 10),
  log: (message) => console.error(`▸ ${message}`),
};

/**
 * The configured Instance for the push-direction `init` producer (ADR-0002).
 * Read from `BEACHFRONT_INSTANCE`; falls back to the public Tool repo so a
 * fork/dev run still resolves, though an Instance should always set it.
 */
const DEFAULT_INSTANCE = "jamesagarside/beachfront";

/** Auto-detect the current `gh` repo when `init` is run without an argument. */
function currentRepoSlug(): string {
  return run("gh", ["repo", "view", "--json", "nameWithOwner", "-q", ".nameWithOwner"]).trim();
}

try {
  const argv = process.argv.slice(2);
  if (argv[0] === "init") {
    const initDeps: InitDeps = {
      run,
      today: () => new Date().toISOString().slice(0, 10),
      encodeBase64: (text) => Buffer.from(text, "utf8").toString("base64"),
      log: (message) => console.error(`▸ ${message}`),
    };
    const repoArg = argv.slice(1).find((a) => !a.startsWith("-")) ?? currentRepoSlug();
    const instance = process.env.BEACHFRONT_INSTANCE?.trim() || DEFAULT_INSTANCE;
    const result = initRepo(repoArg, instance, initDeps);
    console.log(
      `✓ Linked ${result.owner}/${result.repo} onto ` +
        `${result.instance.owner}/${result.instance.repo} — opened PR ${result.prUrl}`,
    );
  } else {
    console.log(runCli(argv, deps));
  }
} catch (error) {
  if (error instanceof LinkError || error instanceof InitError) {
    console.error(`✗ ${error.message}`);
    process.exit(1);
  }
  throw error;
}
