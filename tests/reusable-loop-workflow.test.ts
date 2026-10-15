import { readFileSync } from "node:fs";
import { join } from "node:path";

// Guards the ADR-0013 tracer bullet (#125): the loop harness is delivered as a
// single reusable `workflow_call` body plus thin pinned callers, not copied
// bodies. These assertions pin the invariants the design turns on so a later
// edit can't silently collapse the reusable back into a copied workflow, drop
// `secrets: inherit`, or float a caller to `@main`.
//
// No YAML dependency: the checks read the raw workflow text, matching the
// existing lockfile-consistency test's plain-text approach.

const root = process.cwd();
const read = (p: string) => readFileSync(join(root, p), "utf8");

const REUSABLE = ".github/workflows/sandcastle-loop.yml";
const CALLER = ".github/workflows/sandcastle.yml";
const TEMPLATE = "templates/harness/sandcastle.caller.yml";

describe("reusable loop workflow (ADR-0013)", () => {
  const body = read(REUSABLE);

  it("runs only on workflow_call — it is a body, not a trigger surface", () => {
    expect(body).toMatch(/^on:\s*$/m);
    expect(body).toMatch(/workflow_call:/);
    // The event triggers live in the caller; the reusable body must not carry them.
    expect(body).not.toMatch(/^\s{2}schedule:/m);
    expect(body).not.toMatch(/^\s{2}push:/m);
  });

  it("keeps the whole load-bearing loop body", () => {
    // Clean host tree for merge-to-head (ADR-0011).
    expect(body).toContain("git checkout -- .");
    // Build + run the sandboxed loop.
    expect(body).toContain("npx @ai-hero/sandcastle docker build-image");
    expect(body).toContain("npm run sandcastle");
    // App-token PR-opener mints INSIDE the reusable run (ADR-0007) so CI triggers.
    expect(body).toContain("actions/create-github-app-token@v1");
    // Drop checkout's persisted auth header before the App-token push.
    expect(body).toContain('git config --unset-all "http.https://github.com/.extraheader"');
    // Opens the PR and relabels worked issues in-progress.
    expect(body).toContain("gh pr create");
    expect(body).toContain("--add-label in-progress");
  });

  it("reads its credentials from inherited secrets", () => {
    expect(body).toContain("secrets.CLAUDE_CODE_OAUTH_TOKEN");
    expect(body).toContain("secrets.BEACHFRONT_APP_ID");
    expect(body).toContain("secrets.BEACHFRONT_APP_PRIVATE_KEY");
  });
});

describe("this repo's caller dogfoods the reusable body", () => {
  const caller = read(CALLER);

  it("is thin — delegates to the reusable body via a local uses ref", () => {
    expect(caller).toMatch(/uses:\s*\.\/\.github\/workflows\/sandcastle-loop\.yml/);
    expect(caller).toMatch(/secrets:\s*inherit/);
    // The body must NOT be duplicated in the caller.
    expect(caller).not.toContain("npm run sandcastle");
    expect(caller).not.toContain("gh pr create");
  });

  it("keeps the event triggers, concurrency, and permissions in the caller", () => {
    expect(caller).toMatch(/^\s{2}issues:/m);
    expect(caller).toMatch(/^\s{2}push:/m);
    expect(caller).toMatch(/^\s{2}schedule:/m);
    expect(caller).toMatch(/^\s{2}workflow_dispatch:/m);
    expect(caller).toMatch(/^concurrency:/m);
    expect(caller).toMatch(/^permissions:/m);
  });
});

describe("cross-repo caller template for Managed repos", () => {
  const tmpl = read(TEMPLATE);

  it("pins the reusable body to an immutable Tool-repo ref, never @main", () => {
    // owner/repo/.github/workflows/sandcastle-loop.yml@<tag-or-sha>
    expect(tmpl).toMatch(
      /uses:\s*jamesagarside\/beachfront\/\.github\/workflows\/sandcastle-loop\.yml@\S+/,
    );
    expect(tmpl).not.toMatch(/sandcastle-loop\.yml@main\b/);
  });

  it("inherits secrets and carries the event triggers itself", () => {
    expect(tmpl).toMatch(/secrets:\s*inherit/);
    expect(tmpl).toMatch(/^\s{2}issues:/m);
    expect(tmpl).toMatch(/^\s{2}schedule:/m);
  });
});
