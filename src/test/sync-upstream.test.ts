import { readFileSync } from "node:fs";
import { resolve } from "node:path";

// The Instance <- Tool-repo update axis (ADR-0005): a template-generated Instance
// has unrelated git history to the Tool repo, so upstream updates arrive as a PR
// opened by a template-sync Action, never a raw `git merge`. These guards encode
// the acceptance criteria so a regression (adding a schedule, dropping a seam
// exclusion, swapping in a raw-merge step) fails CI rather than shipping silently.

const repoRoot = resolve(__dirname, "../..");
const read = (rel: string) => readFileSync(resolve(repoRoot, rel), "utf8");

describe("sync-upstream workflow", () => {
  const workflow = read(".github/workflows/sync-upstream.yml");

  it("is manual-dispatch only (no schedule yet, per ADR-0005)", () => {
    expect(workflow).toMatch(/workflow_dispatch:/);
    expect(workflow).not.toMatch(/^\s*schedule:/m);
  });

  it("uses a template-sync Action that handles unrelated histories", () => {
    expect(workflow).toMatch(/actions-template-sync/);
  });

  it("does not fall back to a raw git merge of upstream", () => {
    expect(workflow).not.toMatch(/git merge/);
  });

  it("syncs from the Tool repo", () => {
    expect(workflow).toMatch(/jamesagarside\/beachfront/);
  });
});

describe(".templatesyncignore", () => {
  const ignore = read(".templatesyncignore");

  it.each(["beachfront.config.*", "repos/", ".sandcastle/.env*"])(
    "excludes the per-Instance seam file %s",
    (path) => {
      expect(ignore).toContain(path);
    },
  );
});
