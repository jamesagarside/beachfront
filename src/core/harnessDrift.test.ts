import {
  harnessDrift,
  harnessUpdateCommand,
  HARNESS_VERSION_PATH,
} from "./harnessDrift.ts";

describe("harnessDrift", () => {
  it("is `current` when the installed stamp matches the Tool repo", () => {
    expect(harnessDrift("abc1234", "abc1234")).toEqual({
      status: "current",
      installed: "abc1234",
      current: "abc1234",
    });
  });

  it("is `behind` when the stamps differ, carrying the update command", () => {
    const drift = harnessDrift("abc1234", "def5678", "octo/widgets");
    expect(drift.status).toBe("behind");
    expect(drift.installed).toBe("abc1234");
    expect(drift.current).toBe("def5678");
    expect(drift.hint).toBe("scripts/beachfront-update.sh octo/widgets");
  });

  it("omits the hint on `behind` when no repo slug is given", () => {
    const drift = harnessDrift("abc1234", "def5678");
    expect(drift.status).toBe("behind");
    expect(drift.hint).toBeUndefined();
  });

  it("is `unknown` when the repo ships no stamp (older onboarded repo)", () => {
    expect(harnessDrift(null, "def5678", "octo/widgets")).toEqual({
      status: "unknown",
      installed: null,
      current: "def5678",
    });
  });

  it("is `unknown` when the surface can't resolve its own current version", () => {
    expect(harnessDrift("abc1234", null)).toEqual({
      status: "unknown",
      installed: "abc1234",
      current: null,
    });
  });

  it("treats a blank / whitespace stamp as no stamp, and trims", () => {
    expect(harnessDrift("   ", "def5678").status).toBe("unknown");
    expect(harnessDrift(" abc1234 \n", "abc1234").status).toBe("current");
  });

  it("points the update command at the given repo slug", () => {
    expect(harnessUpdateCommand("octo/widgets")).toBe(
      "scripts/beachfront-update.sh octo/widgets",
    );
  });

  it("names the stamp file both surfaces read", () => {
    expect(HARNESS_VERSION_PATH).toBe(".sandcastle/.beachfront-version");
  });
});
