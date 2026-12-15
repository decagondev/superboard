/** Maps a relative repo link (`DEVLOG.md#entry-005-...`) to a site URL, or null (render as plain text).
 *  Registry values are a URL string or a function (hash) => URL. */
export function makeLinkResolver(registry = {}) {
  return (href) => {
    const [file, hash] = href.replace(/^(\.\/|\.\.\/docs\/|docs\/)/, "").split("#");
    const target = registry[file];
    if (!target) return null;
    if (typeof target === "function") return target(hash);
    return hash ? `${target}#${hash}` : target;
  };
}

import { readdirSync } from "node:fs";
import { resolve } from "node:path";

/** Repo doc links plus one entry per ADR file, found on disk so new ADRs are linked automatically. */
export function buildLinkRegistry(root) {
  const adr = {};
  for (const f of readdirSync(resolve(root, "docs/adr")).filter((f) => /^\d{4}-.+\.md$/.test(f)))
    adr[`adr/${f}`] = () => `/engineering/decisions/${f.slice(0, 4)}/`;
  return { ...DEFAULT_LINKS, ...adr };
}

export const DEFAULT_LINKS = {
  "ARCHITECTURE.md": (hash) => (hash ? `/engineering/#${hash}` : "/engineering/"),
  "METHODOLOGY.md": (hash) => (hash ? `/engineering/process/#${hash}` : "/engineering/process/"),
  "DEPLOYMENT.md": (hash) => (hash ? `/engineering/deployment/#${hash}` : "/engineering/deployment/"),
  "TESTING.md": (hash) => (hash ? `/engineering/testing/#${hash}` : "/engineering/testing/"),
  "KNOWN_GAPS.md": (hash) => (hash ? `/engineering/known-gaps/#${hash}` : "/engineering/known-gaps/"),
  "DEVLOG.md": (hash) => {
    const m = /^entry-(\d+)/.exec(hash ?? "");
    return m ? `/devlog/entry-${m[1].padStart(3, "0")}/` : "/devlog/";
  },
  "BUGS_AND_MITIGATIONS.md": (hash) => (hash ? `/bugs/#${hash}` : "/bugs/"),
  "TOUR.md": () => "/tour/",
};
