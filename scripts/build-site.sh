#!/usr/bin/env bash
# Render Mermaid fences, build the Zola site, then swap code blocks for SVG figures.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

node scripts/mermaid.mjs render
zola build "$@"
./scripts/flatten-llms-output.sh
node scripts/mermaid.mjs replace "$@"
node scripts/markdown-pages.mjs "$@"
