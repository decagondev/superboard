#!/usr/bin/env bash
set -euo pipefail

# Bootstraps GitHub Labels, Wave Milestones, 8 Epic Issues, and 24 Vertical Slice Issues
# Prerequisites: GitHub CLI (`gh`) installed & authenticated, plus `jq` or `python3`.

if ! command -v gh >/dev/null 2>&1; then
  echo "Error: GitHub CLI (gh) is required. Install from https://cli.github.com/"
  exit 1
fi

if ! command -v python3 >/dev/null 2>&1; then
  echo "Error: python3 is required to parse scripts/github/slices.json."
  exit 1
fi

REPO=$(gh repo view --json nameWithOwner -q .nameWithOwner)
echo "Bootstrapping GitHub repo: $REPO"

# 1. Create Labels
declare -A LABELS=(
  ["type:epic"]="6f42c1"
  ["type:slice"]="0e8a16"
  ["type:bug"]="d73a4a"
  ["wave:0"]="1d76db"
  ["wave:1"]="0075ca"
  ["wave:2"]="5319e7"
  ["wave:3"]="006b75"
  ["epic:E1"]="bfdadc"
  ["epic:E2"]="bfdadc"
  ["epic:E3"]="c2e0c6"
  ["epic:E4"]="c2e0c6"
  ["epic:E5"]="fef2c0"
  ["epic:E6"]="fef2c0"
  ["epic:E7"]="d4c5f9"
  ["epic:E8"]="d4c5f9"
  ["size:S"]="ededed"
  ["size:M"]="fbca04"
  ["size:L"]="e99695"
  ["priority:p0"]="b60205"
  ["priority:p1"]="d93f0b"
  ["priority:p2"]="fbca04"
  ["priority:p3"]="0e8a16"
)

echo "Creating labels..."
for name in "${!LABELS[@]}"; do
  gh label create "$name" --color "${LABELS[$name]}" --force >/dev/null
done

# 2. Create Milestones & Issues via Python helper calling `gh`
python3 - <<'PY'
import json, subprocess, sys

with open("scripts/github/slices.json", "r", encoding="utf-8") as f:
    data = json.load(f)

repo = subprocess.check_output(
    ["gh", "repo", "view", "--json", "nameWithOwner", "-q", ".nameWithOwner"],
    text=True
).strip()

# Existing milestones
existing_ms = json.loads(subprocess.check_output(
    ["gh", "api", f"repos/{repo}/milestones?state=all"],
    text=True
))
existing_ms_titles = {m["title"] for m in existing_ms}

print("Creating wave milestones...")
for ms in data["milestones"]:
    if ms["title"] not in existing_ms_titles:
        subprocess.run([
            "gh", "api", f"repos/{repo}/milestones",
            "-f", f"title={ms['title']}",
            "-f", f"description={ms['description']}"
        ], check=True, stdout=subprocess.DEVNULL)
        print(f"  + Milestone: {ms['title']}")

# Fetch existing issues to stay idempotent
existing_issues = json.loads(subprocess.check_output(
    ["gh", "issue", "list", "--state", "all", "--limit", "500", "--json", "title"],
    text=True
))
existing_titles = {i["title"] for i in existing_issues}

print("Creating Epic issues...")
for epic in data["epics"]:
    if epic["title"] in existing_titles:
        print(f"  = Skipping existing: {epic['title']}")
        continue
    slices_md = "\n".join(f"- [ ] {s}" for s in epic["slices"])
    body = f"## Epic Goal\n{epic['goal']}\n\n## Child Slices\n{slices_md}\n\nSee `docs/PRODUCT_ROADMAP.md` for full specifications."
    subprocess.run([
        "gh", "issue", "create",
        "--title", epic["title"],
        "--body", body,
        "--label", "type:epic",
        "--label", epic["wave_label"],
        "--label", f"epic:{epic['id']}",
        "--milestone", epic["wave"]
    ], check=True, stdout=subprocess.DEVNULL)
    print(f"  + Epic: {epic['title']}")

print("Creating Vertical Slice issues...")
for sl in data["slices"]:
    if sl["title"] in existing_titles:
        print(f"  = Skipping existing: {sl['title']}")
        continue
    ac_md = "\n".join(f"- [ ] {c}" for c in sl["acceptance_criteria"])
    body = (
        f"**Slice ID:** `{sl['id']}` | **Epic:** `{sl['epic']}` | **Wave:** {sl['milestone']}\n\n"
        f"## User Story\n{sl['user_story']}\n\n"
        f"## Acceptance Criteria\n{ac_md}\n\n"
        "## Vertical Slice Checklist (DoD)\n"
        "- [ ] Drizzle schema & D1 migration updated (if needed)\n"
        "- [ ] Shared Zod validator & Hono RPC route implemented\n"
        "- [ ] React UI + TanStack Query hook wired\n"
        "- [ ] Unit / API tests passing (`pnpm test` & `pnpm typecheck`)\n"
        "- [ ] `docs/DEVLOG.md` updated (if architectural decision made)"
    )
    subprocess.run([
        "gh", "issue", "create",
        "--title", sl["title"],
        "--body", body,
        "--label", "type:slice",
        "--label", sl["wave_label"],
        "--label", f"epic:{sl['epic']}",
        "--label", sl["size_label"],
        "--milestone", sl["milestone"]
    ], check=True, stdout=subprocess.DEVNULL)
    print(f"  + Slice: {sl['title']}")

print("\nDone! Next: follow docs/GITHUB_PROJECT_SETUP.md to set up your Kanban & Epic boards.")
PY
