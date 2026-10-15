import { readFileSync } from "node:fs";
import { join } from "node:path";

// Guards the on-demand Skill dispatch template (ADR-0004, #18). Distinct from the
// standing autonomous loop (sandcastle.yml, ADR-0006): this is a Viewer running
// ONE named Skill against ONE issue from Beachfront.
//
// workflow_dispatch returns 204 with no run id, so Beachfront finds the run/PR by
// a `correlation_id` it passes in — which this workflow MUST stamp into both the
// branch name and the PR title. This test fails if either stamping is dropped or
// an input goes missing, catching a break at PR time instead of in a runner.

const root = process.cwd();
const wf = readFileSync(
  join(root, ".github/workflows/beachfront-skill.yml"),
  "utf8",
);
const onboard = readFileSync(
  join(root, "scripts/beachfront-onboard.sh"),
  "utf8",
);

describe("beachfront-skill workflow template", () => {
  it("is triggered by workflow_dispatch", () => {
    expect(wf).toMatch(/workflow_dispatch:/);
  });

  for (const input of ["skill", "issue", "correlation_id"] as const) {
    it(`exposes a \`${input}\` dispatch input`, () => {
      expect(wf).toMatch(new RegExp(`^\\s+${input}:\\s*$`, "m"));
    });
  }

  it("marks every dispatch input required", () => {
    const required = wf.match(/required:\s*true/g) ?? [];
    expect(required.length).toBeGreaterThanOrEqual(3);
  });

  it("derives the stamped id from the correlation_id input", () => {
    expect(wf).toMatch(/CID:\s*\$\{\{\s*inputs\.correlation_id\s*\}\}/);
  });

  it("stamps the correlation id into the branch name", () => {
    expect(wf).toMatch(/BRANCH="beachfront-skill\/\$\{CID\}"/);
  });

  it("stamps the correlation id into the PR title", () => {
    expect(wf).toMatch(/--title "Beachfront skill:[^"\n]*\$\{CID\}/);
  });

  it("runs the named skill via the sandcastle skill runner", () => {
    expect(wf).toMatch(/tsx\s+\.sandcastle\/skill\.mts/);
  });
});

describe("onboarding installs the skill template into Managed repos", () => {
  it("copies beachfront-skill.yml into the repo's workflows", () => {
    expect(onboard).toMatch(/beachfront-skill\.yml/);
  });
});
