/**
 * Parity at the reconcile seam (#107, #110): the web write surface
 * ({@link setIssueStateRole}, Octokit) and the plugin surface
 * ({@link runSetTriageRoleTool}, local `gh`) must produce the *same* label
 * change for the same role transition — that's the whole point of sharing one
 * {@link reconcileStateRole}. This drives both surfaces through mocked
 * transports and asserts the effective add/remove label sets match.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { setIssueStateRole } from "../github/editIssue.ts";
import { runSetTriageRoleTool } from "../mcp/triageRole.ts";
import type { RunCommand } from "../mcp/ghDataSource.ts";
import type { EstateDataSource } from "../core/dataSource.ts";
import type { RepoRef } from "../config.ts";
import {
  defaultTriageMapping,
  parseTriageLabels,
  type TriageMapping,
  type TriageStateRole,
} from "./mapping.ts";

const addLabels = vi.fn();
const removeLabel = vi.fn();

vi.mock("octokit", () => ({
  Octokit: vi.fn().mockImplementation(() => ({
    rest: { issues: { addLabels, removeLabel } },
  })),
}));

const REPO: RepoRef = { owner: "octo", repo: "widgets" };

/** The label add/remove a surface performed, normalised for comparison. */
interface LabelOps {
  added: string[];
  removed: string[];
}

/** Drives the web surface, capturing its Octokit label writes. */
async function webOps(
  labels: string[],
  mapping: TriageMapping | null,
  nextRole: TriageStateRole,
): Promise<LabelOps> {
  addLabels.mockResolvedValue({});
  removeLabel.mockResolvedValue({});
  await setIssueStateRole("tok", REPO, 7, labels, mapping, nextRole);

  const added = addLabels.mock.calls.flatMap(
    (c) => (c[0] as { labels: string[] }).labels,
  );
  const removed = removeLabel.mock.calls.map(
    (c) => (c[0] as { name: string }).name,
  );
  return { added: added.sort(), removed: removed.sort() };
}

/** Drives the plugin surface, capturing its `gh issue edit` label flags. */
async function pluginOps(
  labels: string[],
  mapping: TriageMapping | null,
  nextRole: TriageStateRole,
): Promise<LabelOps> {
  const run: RunCommand = (_command, args) => {
    if (args[1] === "view") {
      return JSON.stringify({ labels: labels.map((name) => ({ name })) });
    }
    return "";
  };
  const source: EstateDataSource = {
    listRepos: () => Promise.resolve([REPO]),
    fetchOpenIssues: () => Promise.reject(new Error("unused")),
    fetchTriageMapping: () => Promise.resolve(mapping),
    fetchAgentRuns: () => Promise.resolve([]),
  };
  const result = await runSetTriageRoleTool(run, source, REPO, 7, nextRole);
  const { added, label, removed } = result.structuredContent;
  return {
    added: (added ? [label] : []).sort(),
    removed: [...removed].sort(),
  };
}

describe("web / plugin triage-role parity", () => {
  afterEach(() => vi.clearAllMocks());

  const remapped = parseTriageLabels(
    ["| state role | label |", "| --- | --- |", "| ready-for-agent | fed |"].join(
      "\n",
    ),
  );

  const cases: {
    name: string;
    labels: string[];
    mapping: TriageMapping | null;
    role: TriageStateRole;
  }[] = [
    {
      name: "swaps one state role for another (identity mapping)",
      labels: ["enhancement", "needs-triage"],
      mapping: defaultTriageMapping(),
      role: "ready-for-agent",
    },
    {
      name: "honours a repo's remapped label",
      labels: ["needs-triage"],
      mapping: remapped,
      role: "ready-for-agent",
    },
    {
      name: "falls back to identity labels with no Mapping",
      labels: ["needs-triage"],
      mapping: null,
      role: "ready-for-human",
    },
    {
      name: "is a no-op when the target role is already set",
      labels: ["enhancement", "ready-for-agent"],
      mapping: defaultTriageMapping(),
      role: "ready-for-agent",
    },
  ];

  for (const { name, labels, mapping, role } of cases) {
    it(`produces identical label changes: ${name}`, async () => {
      const web = await webOps(labels, mapping, role);
      const plugin = await pluginOps(labels, mapping, role);
      expect(web).toEqual(plugin);
    });
  }
});
