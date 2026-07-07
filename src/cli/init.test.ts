import { describe, expect, it } from "vitest";
import { parseRegistryFile } from "../registry/registry";
import { InitError, type InitDeps, initRepo } from "./init";

/**
 * A recording fake for the push-direction `init` side effects. Unlike the
 * `link` command (local git in the Instance checkout), `init` runs *inside the
 * onboarded repo* and writes to the configured Instance entirely through `gh`,
 * so every effect is a `gh` invocation. We assert on the sequence of calls and
 * the Registry file body it uploads.
 *
 * By default the Instance-side Registry file does *not* yet exist: a bare
 * `gh api repos/<inst>/contents/<path>` (no `--method`) throws, mirroring a 404.
 */
function makeDeps(
  options: {
    alreadyLinked?: boolean;
    failOn?: (command: string, args: string[]) => boolean;
    login?: string | null;
  } = {},
) {
  const calls: Array<{ command: string; args: string[] }> = [];
  let uploaded: string | undefined;

  const deps: InitDeps = {
    run: (command, args) => {
      calls.push({ command, args });
      if (options.failOn?.(command, args)) {
        throw new Error(`fake: ${command} ${args.join(" ")} failed`);
      }
      if (command === "gh" && args[0] === "api") {
        const path = args[1] ?? "";
        const method = args.includes("--method")
          ? args[args.indexOf("--method") + 1]
          : "GET";
        // Duplicate probe: GET on the contents endpoint.
        if (method === "GET" && path.includes("/contents/")) {
          if (options.alreadyLinked) return '{"name":"x"}\n';
          throw new Error("fake: 404 Not Found");
        }
        if (method === "GET" && path.includes("/git/ref/")) {
          return "deadbeef\n";
        }
        if (args.includes("--jq") || args.includes("-q")) {
          // `gh api user -q .login`
          if (path === "user") return `${options.login ?? "octocat"}\n`;
        }
        if (path === "user") return `${options.login ?? "octocat"}\n`;
        // POST refs / PUT contents
        const contentIdx = args.findIndex((a) => a.startsWith("content="));
        if (contentIdx !== -1) uploaded = args[contentIdx].slice("content=".length);
        return "";
      }
      if (command === "gh" && args[0] === "repo" && args[1] === "view") {
        if (args.includes("defaultBranchRef")) return "main\n";
        return "";
      }
      if (command === "gh" && args[0] === "pr" && args[1] === "create") {
        return "https://github.com/acme/instance/pull/7\n";
      }
      return "";
    },
    today: () => "2026-07-07",
    encodeBase64: (text) => `b64(${text})`,
    log: () => {},
  };

  const ran = (predicate: (c: { command: string; args: string[] }) => boolean) =>
    calls.some(predicate);

  return { deps, calls, ran, uploaded: () => uploaded };
}

describe("initRepo", () => {
  it("opens a link PR on the configured Instance and returns its URL", () => {
    const { deps, calls } = makeDeps();
    const result = initRepo("octo-org/widgets", "acme/instance", deps);

    expect(result).toMatchObject({
      owner: "octo-org",
      repo: "widgets",
      instance: { owner: "acme", repo: "instance" },
      path: "repos/octo-org/widgets.json",
      branch: "link/octo-org-widgets",
      prUrl: "https://github.com/acme/instance/pull/7",
    });

    // The PR is created against the Instance, not the current repo.
    const pr = calls.find((c) => c.args[0] === "pr" && c.args[1] === "create");
    expect(pr?.args).toContain("--repo");
    expect(pr?.args[pr.args.indexOf("--repo") + 1]).toBe("acme/instance");
    expect(pr?.args).toContain("--base");
    expect(pr?.args[pr.args.indexOf("--base") + 1]).toBe("main");
  });

  it("uploads a Registry file the parser accepts, recording linkedBy", () => {
    const { deps, uploaded } = makeDeps({ login: "alice" });
    initRepo("octo-org/widgets", "acme/instance", deps);

    const raw = uploaded();
    expect(raw).toMatch(/^b64\(/);
    const body = raw!.slice("b64(".length, -1);
    const parsed = parseRegistryFile(
      JSON.parse(body),
      "/repos/octo-org/widgets.json",
    );
    expect(parsed).toEqual({
      owner: "octo-org",
      repo: "widgets",
      linkedAt: "2026-07-07",
      linkedBy: "alice",
    });
  });

  it("creates the branch on the Instance from its default-branch head", () => {
    const { deps, calls } = makeDeps();
    initRepo("octo-org/widgets", "acme/instance", deps);

    const createRef = calls.find(
      (c) =>
        c.args[0] === "api" &&
        c.args.includes("--method") &&
        c.args.includes("repos/acme/instance/git/refs"),
    );
    expect(createRef?.args).toContain("ref=refs/heads/link/octo-org-widgets");
    expect(createRef?.args).toContain("sha=deadbeef");
  });

  it("refuses when the repo is already linked on the Instance", () => {
    const { deps } = makeDeps({ alreadyLinked: true });
    expect(() => initRepo("octo-org/widgets", "acme/instance", deps)).toThrow(
      InitError,
    );
    expect(() => initRepo("octo-org/widgets", "acme/instance", deps)).toThrow(
      /already linked/,
    );
  });

  it("refuses when the onboarded repo is inaccessible", () => {
    const { deps } = makeDeps({
      failOn: (c, a) => c === "gh" && a[0] === "repo" && a[1] === "view" && a[2] === "octo-org/widgets",
    });
    expect(() => initRepo("octo-org/widgets", "acme/instance", deps)).toThrow(
      /Cannot access octo-org\/widgets/,
    );
  });

  it("refuses to link an Instance to itself", () => {
    const { deps } = makeDeps();
    expect(() => initRepo("acme/instance", "acme/instance", deps)).toThrow(
      /cannot link itself/i,
    );
  });

  it("rejects a malformed onboarded-repo argument", () => {
    const { deps } = makeDeps();
    expect(() => initRepo("not-a-repo", "acme/instance", deps)).toThrow(InitError);
  });

  it("rejects a malformed configured Instance", () => {
    const { deps } = makeDeps();
    expect(() => initRepo("octo-org/widgets", "bad-instance", deps)).toThrow(
      /Instance/,
    );
  });

  it("omits linkedBy when the login cannot be resolved", () => {
    const { deps, uploaded } = makeDeps({
      failOn: (c, a) => c === "gh" && a[0] === "api" && a[1] === "user",
    });
    initRepo("octo-org/widgets", "acme/instance", deps);
    const raw = uploaded()!;
    const body = raw.slice("b64(".length, -1);
    expect(JSON.parse(body)).toEqual({
      owner: "octo-org",
      repo: "widgets",
      linkedAt: "2026-07-07",
    });
  });
});
