import json
import subprocess
import sys

PROJECT_ID = "PVT_kwHOAHRqns4Bv3WU"
STATUS_FIELD_ID = "PVTSSF_lAHOAHRqns4Bv3WUzht16bo"
STATUS_OPTIONS = {
    "Todo": "f75ad846",
    "In Progress": "47fc9ee4",
    "Done": "98236657",
}
OWNER = "decagondev"
REPO = "decagondev/gravity"


def run_gh(args: list[str]) -> str:
    proc = subprocess.run(
        ["gh", *args],
        text=True,
        encoding="utf-8",
        capture_output=True,
    )
    if proc.returncode != 0:
        raise RuntimeError(proc.stderr.strip() or proc.stdout.strip())
    return proc.stdout.strip()


def graphql(query: str, variables: dict | None = None) -> dict:
    payload: dict = {"query": query}
    if variables:
        payload["variables"] = variables
    proc = subprocess.run(
        ["gh", "api", "graphql", "--input", "-"],
        input=json.dumps(payload),
        text=True,
        encoding="utf-8",
        capture_output=True,
    )
    if proc.returncode != 0:
        raise RuntimeError(proc.stderr.strip() or proc.stdout.strip())
    data = json.loads(proc.stdout)
    if data.get("errors"):
        raise RuntimeError(json.dumps(data["errors"]))
    return data["data"]


def get_project_items() -> dict[int, dict]:
    data = graphql(
        """
        query($id: ID!) {
          node(id: $id) {
            ... on ProjectV2 {
              items(first: 100) {
                nodes {
                  id
                  fieldValueByName(name: "Status") {
                    ... on ProjectV2ItemFieldSingleSelectValue { name }
                  }
                  content {
                    ... on Issue {
                      id
                      number
                      title
                      state
                      labels(first: 10) { nodes { name } }
                      parent { number }
                    }
                  }
                }
              }
            }
          }
        }
        """,
        {"id": PROJECT_ID},
    )
    by_num: dict[int, dict] = {}
    for node in data["node"]["items"]["nodes"]:
        content = node.get("content")
        if content and content.get("number"):
            by_num[content["number"]] = node
    return by_num


def set_status(item_id: str, status_name: str) -> None:
    option_id = STATUS_OPTIONS[status_name]
    graphql(
        """
        mutation($projectId: ID!, $itemId: ID!, $fieldId: ID!, $optionId: String!) {
          updateProjectV2ItemFieldValue(
            input: {
              projectId: $projectId
              itemId: $itemId
              fieldId: $fieldId
              value: { singleSelectOptionId: $optionId }
            }
          ) { projectV2Item { id } }
        }
        """,
        {
            "projectId": PROJECT_ID,
            "itemId": item_id,
            "fieldId": STATUS_FIELD_ID,
            "optionId": option_id,
        },
    )


def cmd_start(issue_num: int) -> None:
    items = get_project_items()
    item = items[issue_num]
    run_gh(["issue", "edit", str(issue_num), "--repo", REPO, "--add-assignee", OWNER])
    set_status(item["id"], "In Progress")
    parent = item["content"].get("parent")
    if parent and parent.get("number"):
        p_num = parent["number"]
        p_item = items.get(p_num)
        if p_item:
            run_gh(["issue", "edit", str(p_num), "--repo", REPO, "--add-assignee", OWNER])
            p_status = (p_item.get("fieldValueByName") or {}).get("name")
            if p_status == "Todo":
                set_status(p_item["id"], "In Progress")
    print(f"Started #{issue_num} ({item['content']['title']}) -> In Progress, assigned {OWNER}")


def tick_issue_boxes(issue_num: int) -> None:
    issue = json.loads(
        run_gh(["issue", "view", str(issue_num), "--repo", REPO, "--json", "body"])
    )
    body = issue.get("body") or ""
    updated = body.replace("- [ ] ", "- [x] ")
    if updated != body:
        run_gh(["issue", "edit", str(issue_num), "--repo", REPO, "--body", updated])


def tick_parent_epic_line(epic_num: int, slice_num: int) -> None:
    issue = json.loads(
        run_gh(["issue", "view", str(epic_num), "--repo", REPO, "--json", "body"])
    )
    body = issue.get("body") or ""
    target = f"- [ ] #{slice_num} "
    replacement = f"- [x] #{slice_num} "
    if target in body:
        run_gh(["issue", "edit", str(epic_num), "--repo", REPO, "--body", body.replace(target, replacement)])


def cmd_done(issue_num: int) -> None:
    items = get_project_items()
    item = items[issue_num]
    tick_issue_boxes(issue_num)
    if item["content"]["state"] != "CLOSED":
        run_gh(["issue", "close", str(issue_num), "--repo", REPO])
    set_status(item["id"], "Done")
    print(f"Completed #{issue_num} -> Done (all checkboxes ticked)")

    parent = item["content"].get("parent")
    if parent and parent.get("number"):
        p_num = parent["number"]
        tick_parent_epic_line(p_num, issue_num)
        # Check if all sub-issues of parent are closed
        p_data = graphql(
            """
            query($owner: String!, $name: String!, $num: Int!) {
              repository(owner: $owner, name: $name) {
                issue(number: $num) {
                  subIssues(first: 50) {
                    nodes { number state }
                  }
                }
              }
            }
            """,
            {"owner": OWNER, "name": "gravity", "num": p_num},
        )
        subs = p_data["repository"]["issue"]["subIssues"]["nodes"]
        if subs and all(s["state"] == "CLOSED" for s in subs):
            tick_issue_boxes(p_num)
            run_gh(["issue", "close", str(p_num), "--repo", REPO])
            if p_num in items:
                set_status(items[p_num]["id"], "Done")
            print(f"All sub-issues complete -> Closed Epic #{p_num} and set Done")


def cmd_status() -> None:
    items = get_project_items()
    counts = {"Todo": 0, "In Progress": 0, "Done": 0}
    for num, item in sorted(items.items()):
        labels = [l["name"] for l in item["content"]["labels"]["nodes"]]
        if "type:slice" in labels:
            st = (item.get("fieldValueByName") or {}).get("name", "Todo")
            counts[st] = counts.get(st, 0) + 1
    print("Slices:", counts)


if __name__ == "__main__":
    action = sys.argv[1]
    if action == "start":
        cmd_start(int(sys.argv[2]))
    elif action == "done":
        cmd_done(int(sys.argv[2]))
    elif action == "status":
        cmd_status()
    else:
        raise SystemExit(f"Unknown action: {action}")
