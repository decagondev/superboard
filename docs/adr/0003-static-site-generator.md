# ADR-0003: A Dependency-Light Static Site Generator for the Project Site

- **Status:** Accepted
- **Date:** 2026-12-14

## Context
The project's story (devlog, bugs and mitigations, plan, quality, gallery) already lives as markdown and JSON in the repository. We want a public site that presents it with the same look as the app, and that **cannot drift** from the repo: if the DEVLOG changes, the site changes.

Options considered:
1. **A framework (Astro, Eleventy, Next, VitePress).** Capable, but each brings a large dependency tree, its own conventions and upgrade churn for what is a handful of generated pages. The look we want (the app's tokens) would be custom either way.
2. **Reuse the app's React + Vite build.** Would couple the product's bundle and release cadence to marketing and docs pages, and ship a client router for pages that are static.
3. **A small Node build script** that reads the repo's markdown and data, renders HTML with a template function, and writes plain files.

## Decision
Option 3. `scripts/site/build.mjs` turns repo files into static HTML in `site-dist/` using Node built-ins and one library, `marked`, for markdown. Pages are plain functions returning strings; CSS and a small amount of vanilla JavaScript (theme toggle, search) live in `site/assets/`. There is no client framework and no router: every page works without JavaScript except search and the theme toggle.

- `pnpm site:build` builds; `pnpm site:dev` serves `site-dist/` locally and rebuilds on change; CI runs the build on every PR.
- Search is a build-time JSON index and a ~60-line client-side matcher, so there is no search service.
- Design tokens are CSS variables copied from the app's palette (slate canvas, sky-blue accent) and verified for WCAG AA contrast by a test, in both light and dark themes.
- Raw HTML in markdown is allowed because the only input is this repository's own, reviewed docs. Everything the generator adds around it is escaped.
- Relative links to repo files that have no page on the site render as plain text rather than dead links (a relative repository path would be a dead link on the site).

## Consequences
- **Positive:** Tiny dependency surface (one runtime dependency), fast builds, output is plain files that any static host (including a Worker with static assets) can serve, and tests can crawl the output for dead links and accessibility problems.
- **Negative:** We own the templating and markdown conventions; no hot-module reload (a full rebuild takes well under a second); adding rich interactive widgets later means hand-written vanilla JS.
