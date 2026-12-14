# GitHub Issues & Projects v2 Setup Guide

This project uses **GitHub Issues** as the ticket store (one issue per Vertical Slice + one parent issue per Epic) and **GitHub Projects v2** as your multi-view command center.

---

## Step 1: Bootstrap Labels, Milestones & Issues

Ensure you have the [GitHub CLI (`gh`)](https://cli.github.com/) authenticated (`gh auth login`) and your repo pushed to GitHub.

```bash
chmod +x scripts/github/bootstrap-github.sh
./scripts/github/bootstrap-github.sh
```

This script automatically creates:
- **Labels:** `wave:0`–`wave:3`, `epic:E1`–`epic:E8`, `type:epic`, `type:slice`, `type:bug`, `priority:p0`–`p3`, `size:S/M/L`
- **Milestones:** `Wave 0 — Foundation`, `Wave 1 — Core Kanban MVP`, `Wave 2 — Task Depth & Collab`, `Wave 3 — Multi-View & Scale`
- **Issues:** 8 Epic issues + 24 Slice tickets (`S01`–`S24`) pre-populated with User Stories, Acceptance Criteria, and Vertical Slice checklists.

---

## Step 2: Create the GitHub Project & Custom Fields

1. In your GitHub repo, open the **Projects** tab → **New project** → choose **Board** → name it **TaskFlow Delivery**.
2. Open **Project Settings → Custom fields** and add:

| Field Name | Type | Options |
| :--- | :--- | :--- |
| **Status** *(built-in)* | Single select | `Backlog`, `Ready`, `In Progress`, `In Review`, `Blocked`, `Done` |
| **Wave** | Single select | `Wave 0`, `Wave 1`, `Wave 2`, `Wave 3` |
| **Epic** | Single select | `E1 Foundation`, `E2 Auth & Workspaces`, `E3 Boards & Lists`, `E4 Tasks & DnD`, `E5 Task Depth`, `E6 Collab & Filter`, `E7 Multi-View`, `E8 Scale & Polish` |
| **Size** | Single select | `S`, `M`, `L` |
| **Priority** | Single select | `P0`, `P1`, `P2`, `P3` |
| **Slice ID** | Text | e.g., `S01`, `S02`... |

3. Add all existing repo issues to the project (or enable the Auto-add workflow below).

---

## Step 3: Configure Your 4 Core Views

Create these four tabs in your GitHub Project:

### View 1: `Kanban Board` (Daily Execution)
- **Layout:** Board
- **Column field:** `Status`
- **Filter:** `label:"type:slice" milestone:"Wave 0 — Foundation"` *(update milestone each wave)*
- **Visible card fields:** `Epic`, `Size`, `Priority`, `Assignees`
- **WIP Limit:** Keep `In Progress` ≤ 2 items.

### View 2: `Epic Board` (Capability Tracking)
- **Layout:** Board (or Table)
- **Group by:** `Epic`
- **Filter:** `label:"type:slice"`
- **Sort by:** `Slice ID` ascending
- **Why:** Instantly see completion progress across every Epic (e.g., how many slices in `E4 Tasks & DnD` are Done).

### View 3: `Wave Roadmap` (Release Planning)
- **Layout:** Table
- **Group by:** `Wave`
- **Visible columns:** `Slice ID`, `Title`, `Epic`, `Status`, `Size`, `Milestone`
- **Why:** High-level release readiness check before shipping a Wave.

### View 4: `Bug Triage` (Quality & Mitigations)
- **Layout:** Table
- **Filter:** `label:"type:bug"`
- **Sort by:** `Priority` ascending
- **Visible columns:** `Title`, `Priority`, `Status`, `Assignees`, `Labels`

---

## Step 4: Enable Built-In Project Automations

Open **Project Menu (`...`) → Workflows** and enable:
1. **Auto-add to project:** Trigger when an issue is created in your repo (`is:issue`).
2. **Item closed:** Automatically set `Status` → `Done`.
3. **Pull request merged:** Automatically set `Status` → `Done` (when PR body includes `Closes #12`).
4. **Item reopened:** Automatically set `Status` → `In Progress`.
