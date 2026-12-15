/**
 * Pure helpers for the screenshot tool: manifest validation and step normalisation.
 * Kept free of Playwright so they can be unit-tested in plain Node.
 */

export const VIEWPORTS = {
  desktop: { width: 1440, height: 900 },
  // wide enough to show a four-column board next to the sidebar
  wide: { width: 1680, height: 960 },
  // tall enough to show a whole task drawer without scrolling
  tall: { width: 1680, height: 1500 },
  laptop: { width: 1280, height: 800 },
  tablet: { width: 820, height: 1180 },
  mobile: { width: 390, height: 844 },
};

export const STEP_KINDS = [
  "goto", "click", "fill", "press", "hover", "wait", "waitFor",
  "scrollTo", "dragHold", "mouseUp", "viewport", "evaluate",
  "focus", "upload", "failRoute", "fulfillRoute", "pinDates",
];

/** Keys whose values are timestamps: pinned so a capture does not depend on the day it was taken. */
export const DATE_KEYS = new Set(["createdAt", "updatedAt", "expiresAt", "joinedAt"]);

/** Returns a copy of a JSON value with every timestamp field set to `iso`. Everything else is untouched. */
export function pinDates(value, iso) {
  if (Array.isArray(value)) return value.map((v) => pinDates(v, iso));
  if (value && typeof value === "object") {
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, DATE_KEYS.has(k) && (typeof v === "string" || typeof v === "number") ? iso : pinDates(v, iso)]));
  }
  return value;
}

/** The instant pinned timestamps are set to: two hours before the frozen clock, so they read "2h ago". */
export function pinnedDate(manifest) {
  return new Date(frozenTime(manifest).getTime() - 2 * 3600_000).toISOString();
}

const ID = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/** Returns a list of human-readable problems; an empty list means the manifest is valid. */
export function validateManifest(manifest) {
  const errors = [];
  if (!manifest || typeof manifest !== "object") return ["manifest must be an object"];
  if (!/^\d{4}-\d{2}-\d{2}$/.test(manifest.today ?? "")) errors.push("`today` must be YYYY-MM-DD");
  if (!Array.isArray(manifest.shots) || manifest.shots.length === 0) return [...errors, "`shots` must be a non-empty array"];

  const seen = new Set();
  manifest.shots.forEach((shot, i) => {
    const where = `shots[${i}]${shot?.id ? ` (${shot.id})` : ""}`;
    if (!ID.test(shot?.id ?? "")) errors.push(`${where}: id must be kebab-case`);
    else if (seen.has(shot.id)) errors.push(`${where}: duplicate id`);
    else seen.add(shot.id);
    if (!shot.title?.trim()) errors.push(`${where}: title is required`);
    if (!shot.caption?.trim()) errors.push(`${where}: caption is required`);
    if (!/^S\d+$/.test(shot.slice ?? "")) errors.push(`${where}: slice must look like S07`);
    if (shot.viewport && !VIEWPORTS[shot.viewport]) errors.push(`${where}: unknown viewport "${shot.viewport}"`);
    if (shot.theme && !["dark", "light"].includes(shot.theme)) errors.push(`${where}: theme must be dark or light`);
    if (shot.scale !== undefined && ![1, 2].includes(shot.scale)) errors.push(`${where}: scale must be 1 or 2`);
    if (!Array.isArray(shot.steps) || shot.steps.length === 0) errors.push(`${where}: steps must be a non-empty array`);
    (shot.steps ?? []).forEach((step, j) => {
      const kinds = Object.keys(step ?? {}).filter((k) => STEP_KINDS.includes(k));
      if (kinds.length !== 1) errors.push(`${where}.steps[${j}]: exactly one step kind is required (${STEP_KINDS.join(", ")})`);
    });
    if (shot.clip && typeof shot.clip !== "string") errors.push(`${where}: clip must be a CSS selector string`);
    if (shot.companion) {
      const c = shot.companion;
      if (!["ada", "grace"].includes(c.as)) errors.push(`${where}: companion.as must be ada or grace`);
      if (c.as === (shot.as ?? "ada")) errors.push(`${where}: companion must be a different user from the main window`);
      for (const key of ["setup", "act"]) {
        if (!Array.isArray(c[key]) || c[key].length === 0) errors.push(`${where}: companion.${key} must be a non-empty array of steps`);
        (c[key] ?? []).forEach((step, j) => {
          if (Object.keys(step ?? {}).filter((k) => STEP_KINDS.includes(k)).length !== 1) errors.push(`${where}: companion.${key}[${j}] needs exactly one step kind`);
        });
      }
      if (!Array.isArray(shot.then) || shot.then.length === 0) errors.push(`${where}: a companion shot needs \`then\` steps to wait for the other window's effect`);
    }
  });
  return errors;
}

/** `docs/screenshots/<id>.png`: one predictable file per shot. */
export function outputName(shot) {
  return `${shot.id}.png`;
}

/** Selects shots by `--only a,b`; unknown ids are an error so typos never silently capture nothing. */
export function selectShots(manifest, only) {
  if (!only || only.length === 0) return manifest.shots;
  const known = new Set(manifest.shots.map((s) => s.id));
  const unknown = only.filter((id) => !known.has(id));
  if (unknown.length) throw new Error(`Unknown shot id(s): ${unknown.join(", ")}`);
  return manifest.shots.filter((s) => only.includes(s.id));
}

export function parseArgs(argv) {
  const out = { only: [], list: false, keepServer: false, reuse: false, noBuild: false, help: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--list") out.list = true;
    else if (a === "--keep-server") out.keepServer = true;
    else if (a === "--reuse") out.reuse = true;
    else if (a === "--no-build") out.noBuild = true;
    else if (a === "--help" || a === "-h") out.help = true;
    else if (a === "--only") out.only = (argv[++i] ?? "").split(",").map((s) => s.trim()).filter(Boolean);
    else if (a.startsWith("--only=")) out.only = a.slice(7).split(",").map((s) => s.trim()).filter(Boolean);
    else throw new Error(`Unknown argument: ${a}`);
  }
  return out;
}

/** The frozen browser clock: noon UTC on the manifest's day, so due-date chips read the same on every run. */
export function frozenTime(manifest) {
  return new Date(`${manifest.today}T12:00:00.000Z`);
}
