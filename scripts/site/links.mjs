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

export const DEFAULT_LINKS = {
  "DEVLOG.md": (hash) => {
    const m = /^entry-(\d+)/.exec(hash ?? "");
    return m ? `/devlog/entry-${m[1].padStart(3, "0")}/` : "/devlog/";
  },
  "BUGS_AND_MITIGATIONS.md": (hash) => (hash ? `/bugs/#${hash}` : "/bugs/"),
  "TOUR.md": () => "/tour/",
};
