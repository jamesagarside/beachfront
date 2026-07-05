import { run, claudeCode } from "@ai-hero/sandcastle";
import { docker } from "@ai-hero/sandcastle/sandboxes/docker";

// On-demand Skill runner (ADR-0004). Runs ONE named Skill against ONE issue —
// distinct from main.mts, the standing loop that drains the ready-for-agent
// backlog (ADR-0006). Launched by .github/workflows/beachfront-skill.yml.
//
// The skill name, issue number, and correlation id arrive via .sandcastle/.env
// (written by that workflow from the dispatch inputs) and are read INSIDE the
// sandbox by .sandcastle/skill-prompt.md. The correlation id is stamped into the
// branch name and PR title by the workflow, not by the agent — the agent's only
// job here is to run the skill and commit.

await run({
  name: "skill",
  sandbox: docker(),
  agent: claudeCode("claude-opus-4-8"),
  promptFile: "./.sandcastle/skill-prompt.md",

  // One dispatch = one skill on one issue.
  maxIterations: 1,

  // Same host-side merge-back as the loop — needs a clean host tree (see
  // sandcastle.yml's "keep the host tree clean" step and ADR-0011).
  branchStrategy: { type: "merge-to-head" },

  hooks: {
    sandbox: {
      onSandboxReady: [{ command: "npm install --no-audit || true" }],
    },
  },
});
