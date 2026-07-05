#!/usr/bin/env bash
#
# render-caller.sh — shared helper for the Beachfront onboard/update scripts.
#
# The autonomous loop is delivered to a Managed repo as a thin PINNED CALLER over
# the Tool repo's reusable body (`sandcastle-loop.yml`, ADR-0013), not as a copied
# body. This renders that caller from `templates/harness/sandcastle.caller.yml`,
# pinning the reusable body to the Tool repo commit the script is running from — an
# immutable SHA ref, so the Managed repo runs a known, gated harness version and
# never a silent `@main` follow. The pin SHA is the same commit the version stamp
# (`.sandcastle/.beachfront-version`) records, so a repo's harness version and its
# caller pin agree.
#
# render_sandcastle_caller <tool_repo_root> <dest_file>

render_sandcastle_caller() {
  local src_root="$1" dest="$2" slug ref
  slug="$(git -C "$src_root" remote get-url origin 2>/dev/null \
    | sed -E 's#(git@github.com:|https://github.com/)##; s#\.git$##')"
  [ -n "$slug" ] || slug="jamesagarside/beachfront"
  ref="$(git -C "$src_root" rev-parse HEAD 2>/dev/null || true)"
  [ -n "$ref" ] || ref="main"
  sed -E "s#uses: [^@[:space:]]*/\.github/workflows/sandcastle-loop\.yml@[^[:space:]]+#uses: ${slug}/.github/workflows/sandcastle-loop.yml@${ref}#" \
    "$src_root/templates/harness/sandcastle.caller.yml" > "$dest"
}
