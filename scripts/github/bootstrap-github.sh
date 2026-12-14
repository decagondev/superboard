#!/usr/bin/env bash
set -euo pipefail

# Bootstraps GitHub Labels, Wave Milestones, 8 Epic Issues, 24 Vertical Slice Issues,
# and native GitHub Sub-issue links.
# Prerequisites: GitHub CLI (`gh`) installed & authenticated, plus `python3` or `python`.

if ! command -v gh >/dev/null 2>&1; then
  echo "Error: GitHub CLI (gh) is required. Install from https://cli.github.com/"
  exit 1
fi

PYTHON_BIN="python3"
if ! command -v python3 >/dev/null 2>&1; then
  if command -v python >/dev/null 2>&1; then
    PYTHON_BIN="python"
  else
    echo "Error: python3 (or python) is required."
    exit 1
  fi
fi

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
"$PYTHON_BIN" "$SCRIPT_DIR/bootstrap-github.py"
