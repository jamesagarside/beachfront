import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import {
  makeIssue,
  makeRun,
  mockDataSource,
} from "../core/testSource.ts";
import { defaultTriageMapping } from "../triage/mapping.ts";
import { useShoreline } from "./useShoreline.ts";

const ALPHA = { owner: "acme", repo: "alpha" };
const BETA = { owner: "acme", repo: "beta" };
const mapping = defaultTriageMapping();

function wrapper() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
}

describe("useShoreline", () => {
  it("builds the core Shoreline view-model from the injected data source", async () => {
    const source = mockDataSource([
      {
        repo: ALPHA,
        mapping,
        issues: [
          makeIssue({ number: 1, labels: [{ name: "needs-triage", color: "" }] }),
          makeIssue({ number: 2, labels: [{ name: "ready-for-agent", color: "" }] }),
        ],
        runs: [
          makeRun({ id: 1, status: "running" }),
          makeRun({ id: 2, status: "queued" }),
        ],
      },
      {
        repo: BETA,
        mapping,
        issues: [makeIssue({ number: 3, labels: [{ name: "ready-for-agent", color: "" }] })],
      },
    ]);

    const { result } = renderHook(
      () => useShoreline("t0ken", [ALPHA, BETA], source),
      { wrapper: wrapper() },
    );

    await waitFor(() => expect(result.current.isPending).toBe(false));

    const { shoreline } = result.current;
    expect(shoreline.tideLine).toEqual({
      repoCount: 2,
      openCount: 3,
      attentionCount: 1, // the lone needs-triage issue in alpha
      runningCount: 1, // running only — queued is waiting
    });
    expect(shoreline.repos[0]).toEqual({
      repo: ALPHA,
      openCount: 2,
      attentionCount: 1,
      runningCount: 1,
    });
    expect(shoreline.repos[1].attentionCount).toBe(0);
  });

  it("skips a repo whose issues can't be read rather than failing the shore", async () => {
    const source = mockDataSource([
      { repo: ALPHA, mapping, issues: [makeIssue({ number: 1 })] },
      { repo: BETA, inaccessible: true },
    ]);

    const { result } = renderHook(
      () => useShoreline("t0ken", [ALPHA, BETA], source),
      { wrapper: wrapper() },
    );

    await waitFor(() => expect(result.current.isPending).toBe(false));

    expect(result.current.shoreline.repos).toHaveLength(1);
    expect(result.current.shoreline.repos[0].repo).toEqual(ALPHA);
    expect(result.current.shoreline.skipped).toEqual([BETA]);
  });

  it("stays idle with no token and reads the seeded cache under the shared keys", async () => {
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    // Seed exactly as demo mode does — same per-repo keys, no token.
    queryClient.setQueryData(["issues", ALPHA.owner, ALPHA.repo], [
      makeIssue({ number: 1, labels: [{ name: "needs-triage", color: "" }] }),
    ]);
    queryClient.setQueryData(["triage-mapping", ALPHA.owner, ALPHA.repo], mapping);
    queryClient.setQueryData(["runs", ALPHA.owner, ALPHA.repo], [
      makeRun({ id: 1, status: "running" }),
    ]);

    const source = mockDataSource([{ repo: ALPHA, inaccessible: true }]);
    const wrap = ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    );

    const { result } = renderHook(
      () => useShoreline(null, [ALPHA], source),
      { wrapper: wrap },
    );

    // The disabled queries resolve from the seed, never touching the source.
    expect(result.current.shoreline.tideLine).toEqual({
      repoCount: 1,
      openCount: 1,
      attentionCount: 1,
      runningCount: 1,
    });
  });
});
