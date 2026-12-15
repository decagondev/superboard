export const MAX_ATTACHMENT_BYTES = 10 * 1024 * 1024; // 10 MB
export const MAX_ATTACHMENTS_PER_TASK = 20;

/** Types we store. SVG and HTML are deliberately absent: both can carry script. */
export const IMAGE_TYPES = ["image/png", "image/jpeg", "image/gif", "image/webp"] as const;

export const ALLOWED_ATTACHMENT_TYPES: readonly string[] = [
  ...IMAGE_TYPES,
  "application/pdf",
  "text/plain",
  "text/markdown",
  "text/csv",
  "application/zip",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "application/vnd.openxmlformats-officedocument.presentationml.presentation",
];

export type AttachmentCheck =
  | { ok: true }
  | { ok: false; reason: "empty" | "too_large" | "type_not_allowed"; message: string };

/** Lower-cased MIME type without parameters (`text/plain; charset=utf-8` -> `text/plain`). */
export function normalizeMime(type: string | null | undefined): string {
  return (type ?? "").split(";")[0].trim().toLowerCase();
}

export function isImageType(type: string): boolean {
  return (IMAGE_TYPES as readonly string[]).includes(normalizeMime(type));
}

/** Metadata check used by the client for instant feedback and by the server as the first gate. */
export function checkAttachment(file: { size: number; type: string }, maxBytes: number = MAX_ATTACHMENT_BYTES): AttachmentCheck {
  if (!Number.isFinite(file.size) || file.size <= 0) {
    return { ok: false, reason: "empty", message: "That file is empty." };
  }
  if (file.size > maxBytes) {
    return { ok: false, reason: "too_large", message: `Files must be ${formatBytes(maxBytes)} or smaller.` };
  }
  if (!ALLOWED_ATTACHMENT_TYPES.includes(normalizeMime(file.type))) {
    return { ok: false, reason: "type_not_allowed", message: "That file type isn't allowed." };
  }
  return { ok: true };
}

const startsWith = (bytes: Uint8Array, sig: number[], offset = 0) =>
  bytes.length >= offset + sig.length && sig.every((b, i) => bytes[offset + i] === b);

/**
 * Server-side content sniffing: a declared image/PDF type must match its magic bytes, so a
 * renamed HTML or script file cannot be stored (and later served) as a "png". Other allowed
 * types (text, office, zip) are not sniffed, because they are only ever served as downloads.
 */
export function contentMatchesType(type: string, bytes: Uint8Array): boolean {
  switch (normalizeMime(type)) {
    case "image/png":
      return startsWith(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    case "image/jpeg":
      return startsWith(bytes, [0xff, 0xd8, 0xff]);
    case "image/gif":
      return startsWith(bytes, [0x47, 0x49, 0x46, 0x38]); // GIF8
    case "image/webp":
      return startsWith(bytes, [0x52, 0x49, 0x46, 0x46]) && startsWith(bytes, [0x57, 0x45, 0x42, 0x50], 8);
    case "application/pdf":
      return startsWith(bytes, [0x25, 0x50, 0x44, 0x46]); // %PDF
    default:
      return true;
  }
}

/**
 * Safe display name: control characters (incl. CR/LF, which would allow header injection) become
 * spaces, only the final path segment is kept (browsers send just the basename, anything else is
 * a traversal attempt), quotes are removed, whitespace is collapsed, leading dots/spaces are
 * dropped, and the length is capped while keeping the extension.
 */
export function sanitizeFileName(name: string): string {
  // eslint-disable-next-line no-control-regex
  const noControl = name.replace(/[\u0000-\u001f\u007f]+/g, " ");
  const basename = noControl.slice(Math.max(noControl.lastIndexOf("/"), noControl.lastIndexOf("\\")) + 1);
  const cleaned = basename.replace(/"/g, "").replace(/\s+/g, " ").replace(/^[.\s]+/, "").trim();
  const base = cleaned || "file";
  if (base.length <= 120) return base;
  const dot = base.lastIndexOf(".");
  const ext = dot > 0 && base.length - dot <= 10 ? base.slice(dot) : "";
  return base.slice(0, 120 - ext.length) + ext;
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(bytes < 10 * 1024 ? 1 : 0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
