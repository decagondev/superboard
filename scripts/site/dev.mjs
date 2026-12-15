// `pnpm site:dev`: build, serve site-dist/ on http://localhost:4321 and rebuild when sources change.
import { createServer } from "node:http";
import { existsSync, readFileSync, statSync, watch } from "node:fs";
import { extname, join, normalize, resolve } from "node:path";
import { ROOT, buildSite } from "./build.mjs";
import { headersFor, parseHeaders } from "./headers.mjs";

const PORT = Number(process.env.PORT || 4321);
const OUT = resolve(ROOT, "site-dist");
const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
};

export function resolveFile(urlPath, out = OUT) {
  const clean = normalize(decodeURIComponent(urlPath.split("?")[0])).replace(/^([/\\])+/, "");
  const file = resolve(out, clean);
  if (!file.startsWith(out)) return null; // path traversal
  if (existsSync(file) && statSync(file).isDirectory()) return join(file, "index.html");
  return file;
}

export function serve(port = PORT) {
  return createServer((req, res) => {
    let file = resolveFile(req.url ?? "/");
    let status = 200;
    if (!file || !existsSync(file)) {
      file = join(OUT, "404.html");
      status = 404;
    }
    const rulesFile = join(OUT, "_headers");
    const extra = existsSync(rulesFile) ? headersFor((req.url ?? "/").split("?")[0], parseHeaders(readFileSync(rulesFile, "utf8"))) : {};
    // Same headers as production, except caching: a dev server should always serve the latest build.
    delete extra["Cache-Control"];
    res.writeHead(status, { "content-type": TYPES[extname(file)] ?? "application/octet-stream", "cache-control": "no-store", ...extra });
    res.end(readFileSync(file));
  }).listen(port);
}

if (process.argv[1]?.endsWith("dev.mjs")) {
  buildSite();
  serve();
  console.log(`Site on http://localhost:${PORT}  (rebuilds when docs, site or scripts/site change)`);
  let timer;
  for (const dir of ["docs", "site", "scripts/site"]) {
    watch(resolve(ROOT, dir), { recursive: true }, () => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        try {
          const { pages } = buildSite();
          console.log(`Rebuilt ${pages.length} pages.`);
        } catch (e) {
          console.error("Rebuild failed:", e.message);
        }
      }, 150);
    });
  }
}
