#!/usr/bin/env -S npx tsx
/**
 * The demo bake producer (#26, ADR-0001). Wires the real Node side effects
 * (`fs` to read the Registry and write the snapshot, Octokit to read GitHub)
 * into the pure orchestration in `src/demo/bake.ts`, then writes the result to
 * `src/demo/demoData.json` — the snapshot the token-less demo mode renders.
 *
 * Run by `.github/workflows/demo-bake.yml` on a schedule with a **read-only**
 * PAT (`BEACHFRONT_READ_TOKEN`). ADR-0001 is the hard rule: only public repos
 * are baked. `isPublic` gates every repo, and any repo whose visibility can't be
 * confirmed public is skipped rather than risked — the snapshot is served
 * world-readable from Pages, so a private repo must never reach it.
 *
 * Like `scripts/beachfront.mts`, this runs via tsx and lives outside the app
 * tsconfig, so it may use `@types/node` the typechecked SPA build can't.
 */
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { Octokit } from "octokit";
import type { RepoRef } from "../src/config.ts";
import { bakeDemoData, type BakeDeps, type DemoRun } from "../src/demo/bake.ts";
import { fetchOpenIssues } from "../src/github/issues.ts";
import { parseRegistry } from "../src/registry/registry.ts";
import { TRIAGE_LABELS_PATH } from "../src/triage/mapping.ts";

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), "..");
const REGISTRY_DIR = join(repoRoot, "repos");
const OUTPUT = join(repoRoot, "src", "demo", "demoData.json");

/** Newest-first workflow runs a demo Viewer watches per repo (matches the live fetch bound). */
const RUN_LIMIT = 14;

const token = process.env.BEACHFRONT_READ_TOKEN?.trim();
if (!token) {
  console.error("✗ BEACHFRONT_READ_TOKEN is required (a read-only PAT).");
  process.exit(1);
}
const octokit = new Octokit({ auth: token });

/**
 * Reads the `repos/` Registry off disk into the path→contents map
 * {@link parseRegistry} expects — the build-time `import.meta.glob` the SPA uses
 * isn't available in a plain Node script.
 */
function loadRegistryFromDisk(): RepoRef[] {
  const files: Record<string, unknown> = {};
  for (const owner of readdirSync(REGISTRY_DIR, { withFileTypes: true })) {
    if (!owner.isDirectory()) continue;
    const ownerDir = join(REGISTRY_DIR, owner.name);
    for (const file of readdirSync(ownerDir)) {
      if (!file.endsWith(".json")) continue;
      const path = `/repos/${owner.name}/${file}`;
      files[path] = JSON.parse(readFileSync(join(ownerDir, file), "utf8"));
    }
  }
  return parseRegistry(files);
}

const deps: BakeDeps = {
  async isPublic({ owner, repo }) {
    try {
      const res = await octokit.rest.repos.get({ owner, repo });
      return res.data.private === false;
    } catch {
      // Can't confirm public → don't bake it (ADR-0001 fails closed).
      return false;
    }
  },
  fetchIssues: (repo) => fetchOpenIssues(token, repo),
  async fetchRuns({ owner, repo }) {
    const res = await octokit.rest.actions.listWorkflowRunsForRepo({
      owner,
      repo,
      per_page: RUN_LIMIT,
    });
    return res.data.workflow_runs.map(
      (run): DemoRun => ({
        id: run.id,
        name: run.name || run.display_title || "Agent run",
        // Raw status/conclusion: the demo loader collapses them itself, so it
        // classifies runs identically to the live fetch.
        status: run.status ?? "",
        conclusion: run.conclusion ?? null,
        url: run.html_url,
        branch: run.head_branch ?? null,
        createdAt: run.created_at,
      }),
    );
  },
  async fetchTriageLabels({ owner, repo }) {
    try {
      const res = await octokit.rest.repos.getContent({
        owner,
        repo,
        path: TRIAGE_LABELS_PATH,
      });
      const data = res.data;
      if (Array.isArray(data) || data.type !== "file") return null;
      return Buffer.from(data.content, "base64").toString("utf8");
    } catch {
      // Absent contract (404) or unreadable repo: bake it as null.
      return null;
    }
  },
  now: () => new Date().toISOString(),
};

const registry = loadRegistryFromDisk();
console.error(`▸ Baking demo snapshot from ${registry.length} Registry repo(s)…`);

const data = await bakeDemoData(registry, deps);
writeFileSync(OUTPUT, JSON.stringify(data, null, 2) + "\n");

console.error(
  `✓ Wrote ${OUTPUT} — ${data.repos.length} public repo(s) baked at ${data.bakedAt}.`,
);
