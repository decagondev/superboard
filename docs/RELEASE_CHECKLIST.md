# Release Checklist

How a Superboard release is cut. The first release, v0.1.0, followed this list.

## Before you start

- [ ] Every slice in the release has a **Completed** entry in `docs/DEVLOG.md`, and its ticket is Done on the board.
- [ ] `docs/KNOWN_GAPS.md` is current (new open items from `docs/BUGS_AND_MITIGATIONS.md` are listed; the tests enforce this).
- [ ] You are on `main`, up to date, with a clean working tree.

## Prepare (on a `slice/` or `release/` branch)

- [ ] Set `version` in `package.json` (Semantic Versioning: 0.x while the product is still settling) and add the release to `scripts/release/releases.json` (`version`, `date`, `through`: the last slice it includes). Slices after `through` stay under Unreleased, so a finished slice can never be back-dated into an older release.
- [ ] `pnpm site:snapshot` to refresh the test count and the board snapshot the site shows.
- [ ] `pnpm changelog` to regenerate `CHANGELOG.md`. It is built from the devlog, the plan and the bug register; never edit it by hand. The release date is fixed the first time a version is written.
- [ ] `pnpm eval:gate` passes (typecheck, full test suite, production build), and so do `pnpm changelog:check`, `pnpm tour:check` and `pnpm site:audit`.
- [ ] If the UI changed, `pnpm shots` and review the new images.
- [ ] Open a pull request that closes the release ticket; CI must pass; merge it.

## Tag and publish (from `main`, after the merge)

- [ ] `git checkout main && git pull --ff-only`
- [ ] `git tag -a vX.Y.Z -m "Superboard vX.Y.Z"` then `git push origin vX.Y.Z`
- [ ] `pnpm release:notes > release-notes.md` and read it: the highlights, the known gaps and the counts must be true.
- [ ] `gh release create vX.Y.Z --verify-tag --title "Superboard vX.Y.Z" --notes-file release-notes.md docs/screenshots/board-kanban.png`
- [ ] Open the release page and check the screenshot renders and the known-gaps list is there.

## After

- [ ] Mark the release ticket Done on the board.
- [ ] Add a DEVLOG entry if anything about the release process surprised you, and fix this checklist.
- [ ] Do **not** publish the project site as part of a release unless the owner has said so explicitly (putting it online under the owner's Cloudflare account is the owner's call). If it has been published, add its address to the README and the release notes (`gh release edit`).

## If something is wrong after tagging

Do not move or delete a published tag. Fix forward with a patch release (X.Y.Z+1) and note the problem in its changelog.
