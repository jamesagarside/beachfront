import { describe, expect, it } from "vitest";
import {
  InitError,
  type InitDeps,
  SANDCASTLE_INIT_ARGS,
  initSandcastle,
} from "./init";

/**
 * A recording fake for the side-effecting dependencies. `initSandcastle`'s value
 * is the command it runs and its idempotency guard, so we assert on the recorded
 * calls rather than shelling out to the real Sandcastle CLI.
 */
function makeDeps(
  options: {
    existing?: string[];
    // Files that `sandcastle init` "creates" when `run` is invoked.
    scaffolds?: string[];
    failOn?: (command: string, args: string[]) => boolean;
  } = {},
) {
  const calls: Array<{ command: string; args: string[] }> = [];
  const existing = new Set(options.existing ?? []);

  const deps: InitDeps = {
    exists: (path) => existing.has(path),
    run: (command, args) => {
      calls.push({ command, args });
      if (options.failOn?.(command, args)) {
        throw new Error(`fake: ${command} ${args.join(" ")} failed`);
      }
      // Model the real side effect: a successful init writes the scaffold.
      for (const path of options.scaffolds ?? []) existing.add(path);
      return "";
    },
    log: () => {},
  };

  return { deps, calls };
}

const CONFIG = ".sandcastle/main.mts";

describe("initSandcastle", () => {
  it("invokes `sandcastle init` with Beachfront's canonical scaffold choices", () => {
    const { deps, calls } = makeDeps({ scaffolds: [CONFIG] });

    const result = initSandcastle(deps);

    expect(calls).toHaveLength(1);
    expect(calls[0]).toEqual({ command: "npx", args: SANDCASTLE_INIT_ARGS });
    // The Beachfront overlay is a simple-loop / claude-code / docker / github-issues loop.
    expect(SANDCASTLE_INIT_ARGS).toEqual(
      expect.arrayContaining([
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
      ]),
    );
    expect(result).toEqual({ scaffolded: true, path: ".sandcastle" });
  });

  it("is idempotent — a repo already scaffolded is a no-op, not a re-run", () => {
    const { deps, calls } = makeDeps({ existing: [CONFIG] });

    const result = initSandcastle(deps);

    expect(calls).toHaveLength(0);
    expect(result).toEqual({ scaffolded: false, path: ".sandcastle" });
  });

  it("throws InitError when the scaffold ran but left no config behind", () => {
    // `run` succeeds but produces nothing — a broken/partial scaffold.
    const { deps } = makeDeps({ scaffolds: [] });

    expect(() => initSandcastle(deps)).toThrow(InitError);
  });
});
