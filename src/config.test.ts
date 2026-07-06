import { instanceRepo, parseRepoRef } from "./config.ts";

describe("instanceRepo", () => {
  it("falls back to the Tool-repo dev default when the env var is unset", () => {
    // No VITE_BEACHFRONT_INSTANCE_REPO in the test env, so the dev-only default
    // stands in. A deployed Instance sets it to its own repo in the Pages build.
    expect(instanceRepo()).toEqual({
      owner: "jamesagarside",
      repo: "beachfront",
    });
  });
});

describe("parseRepoRef", () => {
  it("splits an owner/repo slug", () => {
    expect(parseRepoRef("jamesagarside/beachfront")).toEqual({
      owner: "jamesagarside",
      repo: "beachfront",
    });
  });

  it("tolerates surrounding whitespace", () => {
    expect(parseRepoRef("  octocat/hello-world  ")).toEqual({
      owner: "octocat",
      repo: "hello-world",
    });
  });

  it("rejects a slug without a slash", () => {
    expect(() => parseRepoRef("beachfront")).toThrow(/owner\/repo/i);
  });
});
