# The Project Site

A static site generated from this repository's own markdown and data: the devlog, the plan, quality evidence, the screenshot gallery, the bug register and the engineering notes. The design choice is in [ADR-0003](adr/0003-static-site-generator.md).

## Working with it

```bash
pnpm site:dev        # build, serve on http://localhost:4321 and rebuild when docs, site or the generator change
pnpm site:build      # build into site-dist/ (git-ignored)
pnpm site:audit      # real-Chrome check: axe incl. colour contrast in both themes, phone-width overflow,
                     # the Content-Security-Policy, theme toggle, search and the bug filters
pnpm site:snapshot   # refresh site/data/quality.json (runs the full test suite) and plan.json (the project board, via your gh login)
```

Nothing on the site is typed in by hand: pages are rendered from `docs/*.md`, `scripts/github/slices.json`, the committed snapshots in `site/data/`, and the screenshot index. Tests crawl the output for dead links and anchors, check structure and accessibility, and check the docs against the bug register.

## Publishing (gated)

The site is built to be served as a **static-assets Cloudflare Worker** named `superboard-site` (`wrangler.site.jsonc`). Security headers, including a Content-Security-Policy that allows only the one inline theme script by hash, are generated into `site-dist/_headers`; the dev server and the audit apply the same headers, so a policy that breaks a page is caught before deploy.

**It is not published, and must not be without the owner's explicit go-ahead,** because the site exposes devlog, bug and plan content from a private repository.

When the owner approves, either:

- **By hand:** `wrangler login` (or set `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID`), then `pnpm site:deploy -- --owner-approved`. The script refuses without that flag. It builds with `SITE_LINK_ISSUES=0`, so links into the private GitHub repository become plain issue numbers.
- **From CI:** add the repository secrets `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID`, then set the repository variable `SITE_DEPLOY_ENABLED` to `true`. `.github/workflows/site.yml` then deploys on every push to `main`. Unset the variable to stop.

After publishing, add the address to the README and the GitHub Release.

## Decisions to make before publishing

- Whether the plan pages should link to GitHub issues (only useful if the repository is public).
- Whether the devlog, which is candid about bugs and gaps, is meant for a public audience.
- A custom domain, if wanted (a Workers route or custom domain on `superboard-site`).
