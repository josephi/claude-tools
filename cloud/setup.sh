#!/usr/bin/env bash
# Setup script for a Claude Code cloud environment: installs the bench rules, skills and agents under ~/.claude.
# Pin BENCH_REF to a full commit id, so a later push to the repo cannot change what your sessions run.
set -euo pipefail

BENCH_REF="${BENCH_REF:?set BENCH_REF to a full commit id of josephi/claude-tools}"
[[ "$BENCH_REF" =~ ^[0-9a-f]{40}$ ]] || { echo "BENCH_REF must be a full 40-character commit id" >&2; exit 1; }

target="${CLAUDE_CONFIG_DIR:-$HOME/.claude}"
work="$(mktemp -d)"
trap 'rm -rf -- "$work"' EXIT

git -C "$work" init -q
git -C "$work" fetch -q --depth 1 "${BENCH_REPO:-https://github.com/josephi/claude-tools}" "$BENCH_REF"
git -C "$work" checkout -q FETCH_HEAD

mkdir -p "$target/skills" "$target/agents"
cp -R "$work"/skills/. "$target/skills/"
cp "$work"/agents/*.md "$target/agents/"
{ echo; cat "$work/CLAUDE.md"; } >> "$target/CLAUDE.md"
echo "bench $BENCH_REF installed in $target"
