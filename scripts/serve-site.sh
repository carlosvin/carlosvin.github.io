#!/usr/bin/env bash
# Render Mermaid SVGs, rebuild the site, and serve public/ with diagram figures.
# zola serve keeps HTML in memory, so rewriting public/ would not change the preview.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

INTERFACE="0.0.0.0"
PORT="1111"
build_args=()
prev=""
for arg in "$@"; do
  if [ "$prev" = "--base-url" ]; then
    build_args+=(--base-url "$arg")
    prev=""
    continue
  fi
  if [ "$arg" = "--base-url" ]; then
    prev="$arg"
    continue
  fi
  if [ "$prev" = "--interface" ] || [ "$prev" = "-i" ]; then
    INTERFACE="$arg"
    prev=""
    continue
  fi
  if [ "$prev" = "--port" ] || [ "$prev" = "-p" ]; then
    PORT="$arg"
    prev=""
    continue
  fi
  case "$arg" in
    --interface|-i|--port|-p) prev="$arg" ;;
  esac
done

# Match zola serve: local preview must load this checkout's CSS/JS, not production.
if [ "${#build_args[@]}" -eq 0 ]; then
  build_args+=(--base-url "http://127.0.0.1:${PORT}")
fi

./scripts/build-site.sh "${build_args[@]}"

python3 -m http.server "$PORT" --bind "$INTERFACE" --directory public &
server_pid=$!

cleanup() {
  kill "$server_pid" 2>/dev/null || true
  wait "$server_pid" 2>/dev/null || true
}
trap cleanup EXIT INT TERM

site_stamp() {
  python3 - <<'PY'
import hashlib
from pathlib import Path

digest = hashlib.sha256()
roots = [Path("content"), Path("templates"), Path("static"), Path("config.toml")]
for root in roots:
    paths = [root] if root.is_file() else sorted(p for p in root.rglob("*") if p.is_file())
    for path in paths:
        if "static/mermaid" in path.as_posix():
            continue
        digest.update(path.as_posix().encode())
        digest.update(b"\0")
        digest.update(str(path.stat().st_mtime_ns).encode())
        digest.update(b"\0")
print(digest.hexdigest())
PY
}

echo "Serving rewritten site at http://${INTERFACE}:${PORT}"

last_stamp="$(site_stamp)"
while kill -0 "$server_pid" 2>/dev/null; do
  current_stamp="$(site_stamp)"
  if [ "$current_stamp" != "$last_stamp" ]; then
    if ./scripts/build-site.sh "${build_args[@]}"; then
      last_stamp="$current_stamp"
    fi
  fi
  sleep 0.5
done

# The watch loop ends when the HTTP server exits. Return that status so a
# bind failure (port already in use) is not reported as a successful serve.
wait "$server_pid"
