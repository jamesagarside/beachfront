import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  AgentAssignError,
  AgentUnavailableError,
  COPILOT_AGENT_LOGIN,
  assignIssueToAgent,
} from "./assignAgent.ts";

const graphql = vi.fn();

vi.mock("octokit", () => ({
  Octokit: vi.fn().mockImplementation(() => ({ graphql })),
}));

const REPO = { owner: "acme", repo: "gadgets" };

// A suggestedActors response that offers Copilot as an assignable actor.
function actorsWithCopilot() {
  return {
    repository: {
      issue: { id: "ISSUE_NODE_1" },
      suggestedActors: {
        nodes: [
          { login: "octocat", id: "USER_1", __typename: "User" },
          { login: COPILOT_AGENT_LOGIN, id: "BOT_COPILOT", __typename: "Bot" },
        ],
      },
    },
  };
}

beforeEach(() => vi.clearAllMocks());

describe("assignIssueToAgent", () => {
  it("assigns the Copilot coding agent to the issue and returns its login", async () => {
    graphql
      .mockResolvedValueOnce(actorsWithCopilot()) // suggestedActors lookup
      .mockResolvedValueOnce({
        replaceActorsForAssignable: { assignable: { number: 7 } },
      });

    const result = await assignIssueToAgent("tok", REPO, 7);

    expect(result).toEqual({ login: COPILOT_AGENT_LOGIN });
    // The mutation targets the issue node and the Copilot bot actor.
    expect(graphql).toHaveBeenNthCalledWith(
      2,
      expect.stringContaining("replaceActorsForAssignable"),
      { assignableId: "ISSUE_NODE_1", actorIds: ["BOT_COPILOT"] },
    );
  });

  it("throws AgentUnavailableError when Copilot isn't an assignable actor", async () => {
    graphql.mockResolvedValueOnce({
      repository: {
        issue: { id: "ISSUE_NODE_1" },
        suggestedActors: {
          nodes: [{ login: "octocat", id: "USER_1", __typename: "User" }],
        },
      },
    });

    await expect(assignIssueToAgent("tok", REPO, 7)).rejects.toBeInstanceOf(
      AgentUnavailableError,
    );
    // We never attempt the mutation if Copilot isn't available.
    expect(graphql).toHaveBeenCalledTimes(1);
  });

  it("maps a 403 (e.g. an App token) to a token-requirements error", async () => {
    graphql.mockRejectedValueOnce({ status: 403 });

    await expect(
      assignIssueToAgent("app-token", REPO, 7),
    ).rejects.toBeInstanceOf(AgentAssignError);
  });

  it("errors when the issue can't be found", async () => {
    graphql.mockResolvedValueOnce({
      repository: { issue: null, suggestedActors: { nodes: [] } },
    });

    await expect(assignIssueToAgent("tok", REPO, 99)).rejects.toBeInstanceOf(
      AgentAssignError,
    );
  });
});
