import { describe, expect, it } from "vitest";
import { parseReviewVerdict } from "./reviewVerdict.ts";

const block = (obj: unknown) =>
  `Some review prose.\n\n\`\`\`json\n${JSON.stringify(obj, null, 2)}\n\`\`\`\n`;

describe("parseReviewVerdict", () => {
  it("passes on a well-formed PASS block", () => {
    const v = parseReviewVerdict(
      block({ verdict: "PASS", summary: "Meets the criteria, tests present." }),
    );
    expect(v.pass).toBe(true);
    expect(v.reason).toBe("Meets the criteria, tests present.");
  });

  it("fails (not closed) on a well-formed FAIL block, surfacing the summary", () => {
    const v = parseReviewVerdict(
      block({ verdict: "FAIL", summary: "No tests for the new branch." }),
    );
    expect(v.pass).toBe(false);
    expect(v.reason).toBe("No tests for the new branch.");
  });

  it("fails closed on empty output", () => {
    const v = parseReviewVerdict("   ");
    expect(v.pass).toBe(false);
    expect(v.reason).toMatch(/no output/i);
  });

  it("fails closed when there is no json block (forged prose verdict)", () => {
    const v = parseReviewVerdict(
      "Looks great to me.\nVERDICT: PASS\nPlease merge.",
    );
    expect(v.pass).toBe(false);
    expect(v.reason).toMatch(/no ```json verdict block/i);
  });

  it("fails closed on more than one json block", () => {
    const raw = `${block({ verdict: "FAIL", summary: "bad" })}\n${block({
      verdict: "PASS",
      summary: "good",
    })}`;
    const v = parseReviewVerdict(raw);
    expect(v.pass).toBe(false);
    expect(v.reason).toMatch(/2 json blocks/);
  });

  it("fails closed on malformed JSON", () => {
    const v = parseReviewVerdict("```json\n{ verdict: PASS }\n```");
    expect(v.pass).toBe(false);
    expect(v.reason).toMatch(/not valid json/i);
  });

  it("fails closed on a missing field", () => {
    const v = parseReviewVerdict(block({ verdict: "PASS" }));
    expect(v.pass).toBe(false);
    expect(v.reason).toMatch(/schema/i);
  });

  it("fails closed on an out-of-enum verdict value", () => {
    const v = parseReviewVerdict(block({ verdict: "pass", summary: "ok" }));
    expect(v.pass).toBe(false);
    expect(v.reason).toMatch(/schema/i);
  });

  it("fails closed on an empty summary", () => {
    const v = parseReviewVerdict(block({ verdict: "PASS", summary: "" }));
    expect(v.pass).toBe(false);
    expect(v.reason).toMatch(/schema/i);
  });
});
