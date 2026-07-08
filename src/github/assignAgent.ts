import { Octokit } from "octokit";
import type { RepoRef } from "../config.ts";

/**
 * Hand an authored issue to GitHub's Copilot coding agent (#71). This is the
 * low-infrastructure "send to an agent" path (#61): no Claude hosting and no
 * Worker — it reuses the Viewer-token write model Beachfront already uses
 * (consistent with #17), assigning the issue to the `copilot-swe-agent` actor
 * so Copilot opens a PR asynchronously. The resulting Agent run/PR then surfaces
 * in the per-repo agent overlay (#66).
 *
 * Token requirements (from GitHub's docs):
 *   - Must be a **user PAT**, not a GitHub App token — Copilot is billed per
 *     user, so the assignment API rejects App tokens.
 *   - Classic PAT needs `repo` scope; fine-grained needs Issues + Pull requests
 *     (and Contents / Actions) = Write.
 *   - Copilot with the **coding agent enabled** for that user + repo. When it
 *     isn't, Copilot never appears among the repo's assignable actors and we
 *     surface {@link AgentUnavailableError} rather than a raw failure.
 */
export class AgentAssignError extends Error {}

/**
 * The Copilot coding agent isn't an option for this repo/user — either the
 * feature is off or the token's owner has no Copilot access. Callers render a
 * calm "unavailable" state instead of an error.
 */
export class AgentUnavailableError extends AgentAssignError {}

/** The actor login GitHub uses for the Copilot coding agent. */
export const COPILOT_AGENT_LOGIN = "copilot-swe-agent";

const APP_TOKEN_MESSAGE =
  "Assigning an issue to the Copilot coding agent needs your own user token " +
  "(a PAT with repo / Issues + Pull requests write), not an App token — " +
  "Copilot is billed per user.";

const UNAVAILABLE_MESSAGE =
  "The Copilot coding agent isn't available for this repo. Enable Copilot's " +
  "coding agent for your account and this repository, then try again.";

/** Repo id + assignable actors that can be assigned an issue. */
type SuggestedActorsResult = {
  repository: {
    issue: { id: string } | null;
    suggestedActors: {
      nodes: Array<{ login: string; id?: string; __typename: string } | null>;
    };
  } | null;
};

const SUGGESTED_ACTORS_QUERY = `
  query ($owner: String!, $repo: String!, $number: Int!) {
    repository(owner: $owner, name: $repo) {
      issue(number: $number) {
        id
      }
      suggestedActors(
        capabilities: [CAN_BE_ASSIGNED]
        first: 100
      ) {
        nodes {
          login
          __typename
          ... on Bot {
            id
          }
          ... on User {
            id
          }
        }
      }
    }
  }
`;

const REPLACE_ACTORS_MUTATION = `
  mutation ($assignableId: ID!, $actorIds: [ID!]!) {
    replaceActorsForAssignable(
      input: { assignableId: $assignableId, actorIds: $actorIds }
    ) {
      assignable {
        ... on Issue {
          number
        }
      }
    }
  }
`;

function isCopilotAgent(login: string): boolean {
  return (
    login === COPILOT_AGENT_LOGIN || login.toLowerCase() === "copilot"
  );
}

function wrapAssignError(err: unknown): never {
  if (err instanceof AgentAssignError) throw err;
  const status = (err as { status?: number }).status;
  if (status === 401 || status === 403) {
    throw new AgentAssignError(APP_TOKEN_MESSAGE);
  }
  throw err;
}

/**
 * Assign the issue to the Copilot coding agent as the Viewer, returning the
 * agent's assignee login on success. Throws {@link AgentUnavailableError} when
 * Copilot isn't an assignable actor for this repo/user, and {@link
 * AgentAssignError} (with a token-requirements message) on 401/403 — the shape
 * the UI shows calmly.
 */
export async function assignIssueToAgent(
  token: string,
  { owner, repo }: RepoRef,
  issueNumber: number,
): Promise<{ login: string }> {
  const octokit = new Octokit({ auth: token });

  try {
    const data = await octokit.graphql<SuggestedActorsResult>(
      SUGGESTED_ACTORS_QUERY,
      { owner, repo, number: issueNumber },
    );

    const issueId = data.repository?.issue?.id;
    if (!issueId) {
      throw new AgentAssignError(
        `Couldn't find issue #${issueNumber} in ${owner}/${repo}.`,
      );
    }

    const copilot = data.repository?.suggestedActors.nodes.find(
      (node): node is { login: string; id: string; __typename: string } =>
        node != null && typeof node.id === "string" && isCopilotAgent(node.login),
    );
    if (!copilot) {
      throw new AgentUnavailableError(UNAVAILABLE_MESSAGE);
    }

    await octokit.graphql(REPLACE_ACTORS_MUTATION, {
      assignableId: issueId,
      actorIds: [copilot.id],
    });

    return { login: copilot.login };
  } catch (err: unknown) {
    wrapAssignError(err);
  }
}
