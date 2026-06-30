#!/usr/bin/env bash
# Serve the Robot Learning 2026 lessons site on localhost.
set -e
cd "$(dirname "$0")"
PORT="${1:-8000}"
echo "Robot Learning 2026 — lessons"
echo "Open:  http://localhost:${PORT}/"
echo "(Ctrl+C to stop)"
exec python3 -m http.server "$PORT"
