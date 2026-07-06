#!/usr/bin/env -S npx tsx
/**
 * Thin Node CLI over `parseReviewVerdict` (src/loop/reviewVerdict.ts), used by
 * `.github/workflows/auto-review.yml` to turn the independent review agent's
 * output into a strict, fail-closed verdict (ADR-0012, issue #111).
 *
 * Usage:  review-verdict.mts <review-output-file>
 *
 * Reads the review text from the given file, parses it, and prints a single-line
 * JSON object `{"pass":boolean,"reason":string}` to stdout for the workflow to
 * consume with jq. Any read error, like any parse ambiguity, fails closed.
 */
import { readFileSync } from "node:fs";
import { parseReviewVerdict } from "../src/loop/reviewVerdict.ts";

const path = process.argv[2];
if (!path) {
  process.stdout.write(
    JSON.stringify({ pass: false, reason: "No review file path given. Failing closed." }),
  );
  process.exit(0);
}

let raw = "";
try {
  raw = readFileSync(path, "utf8");
} catch {
  process.stdout.write(
    JSON.stringify({ pass: false, reason: "Could not read review output. Failing closed." }),
  );
  process.exit(0);
}

process.stdout.write(JSON.stringify(parseReviewVerdict(raw)));
