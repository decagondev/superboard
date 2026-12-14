# GitHub Issues & Projects v2 Setup Guide

This project uses **GitHub Issues** as the ticket store (8 parent **Epic** issues + 24 **Vertical Slice** sub-issues) and **GitHub Projects v2** (`Gravity delivery`) as the multi-view delivery board.

---

## Step 1: Bootstrap Labels, Milestones, Issues & Sub-Issues

Ensure you have the [GitHub CLI (`gh`)](https://cli.github.com/) authenticated (`gh auth login`) and your repo pushed to GitHub.

```bash
# Bash / macOS / Linux / Git Bash
./scripts/github/bootstrap-github.sh

# Or cross-platform Python (Windows PowerShell / Linux / macOS)
python scripts/github/bootstrap-github.py
```

This script idempotently creates:
- **Labels:** `wave:0`–`wave:3`, `epic:E1`–`epic:E8`, `type:epic`, `type:slice`, `type:bug`, `priority:p0`–`p3`, `size:S/M/L`
- **Milestones:** `Wave 0 — Foundation`, `Wave 1 — Core Kanban MVP`, `Wave 2 — Task Depth & Collab`, `Wave 3 — Multi-View & Scale`
- **Issues:** 8 Epic issues (`#1`–`#8`) + 24 Slice sub-issues (`S01`–`S24`, `#9`–`#32`) pre-populated with User Stories, Acceptance Criteria, and Vertical Slice checklists
- **Native Sub-issue links:** Every Slice (`S01`–`S24`) is linked as a native GitHub Sub-issue under its parent Epic (`E1`–`E8`) so cards show their parent Epic pill and Epics track sub-issue completion progress automatically.

---

## Step 2: Create & Configure the GitHub Project

Make sure your `gh` token includes the `project` scope (`gh auth refresh -s project`), then run:

```bash
python scripts/github/setup-project.py --title "Gravity delivery"
```

This creates/links the project to the repository, adds all Epics and Slices with Status defaulting to `Todo` (or `Done` if closed), and configures:
- **Status** *(built-in)*: `Todo`, `In Progress`, `Done`
- **View — `Delivery`** *(Board)*:
  - **Column field:** `Status`
  - **Filter:** `label:"type:slice"`
  - **Visible card fields:** `Title`, `Assignees`, `Labels`, `Milestone`, `Parent issue`
  - **WIP Limit:** Keep `In Progress` ≤ 2 items.
- **View — `Epics`** *(Table)*:
  - **Filter:** `label:"type:epic"`
  - **Visible columns:** `Title`, `Status`, `Labels`, `Milestone`, `Sub-issues progress`

---

## Step 3: Built-In Project Automations (Workflows)

GitHub Projects v2 enables 6 built-in workflows by default on new projects (`Auto-add sub-issues to project`, `Auto-close issue`, `Item added to project`, `Item closed`, `Pull request linked to issue`, `Pull request merged`). Optionally enable **Auto-add to project** in **Project Menu (`...`) → Workflows** for `is:issue` if you want newly filed standalone bug tickets added automatically.
