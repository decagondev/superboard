import { describe, expect, it } from "vitest";
import {
  MAX_ATTACHMENT_BYTES,
  checkAttachment,
  contentMatchesType,
  formatBytes,
  isImageType,
  normalizeMime,
  sanitizeFileName,
} from "./attachment";

const bytes = (...b: number[]) => new Uint8Array(b);
const ascii = (s: string) => new TextEncoder().encode(s);

describe("attachment validation (S22 unit)", () => {
  it("accepts allowed types and rejects empty, oversized and disallowed files", () => {
    expect(checkAttachment({ size: 100, type: "image/png" })).toEqual({ ok: true });
    expect(checkAttachment({ size: MAX_ATTACHMENT_BYTES, type: "application/pdf" })).toEqual({ ok: true });
    expect(checkAttachment({ size: 0, type: "image/png" })).toMatchObject({ ok: false, reason: "empty" });
    expect(checkAttachment({ size: MAX_ATTACHMENT_BYTES + 1, type: "image/png" })).toMatchObject({ ok: false, reason: "too_large" });
    expect(checkAttachment({ size: NaN, type: "image/png" })).toMatchObject({ ok: false, reason: "empty" });
  });

  it("blocks script-capable types such as SVG, HTML and executables", () => {
    for (const type of ["image/svg+xml", "text/html", "application/javascript", "application/x-msdownload", "application/octet-stream", ""]) {
      expect(checkAttachment({ size: 10, type })).toMatchObject({ ok: false, reason: "type_not_allowed" });
    }
  });

  it("normalises MIME parameters and case", () => {
    expect(normalizeMime("Text/Plain; charset=UTF-8")).toBe("text/plain");
    expect(checkAttachment({ size: 5, type: "TEXT/PLAIN; charset=utf-8" })).toEqual({ ok: true });
    expect(isImageType("IMAGE/PNG")).toBe(true);
    expect(isImageType("application/pdf")).toBe(false);
  });

  it("sniffs magic bytes so a renamed file cannot masquerade as an image or PDF", () => {
    const png = bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0);
    expect(contentMatchesType("image/png", png)).toBe(true);
    expect(contentMatchesType("image/png", ascii("<html><script>alert(1)</script>"))).toBe(false);
    expect(contentMatchesType("image/jpeg", bytes(0xff, 0xd8, 0xff, 0xe0))).toBe(true);
    expect(contentMatchesType("image/gif", ascii("GIF89a"))).toBe(true);
    expect(contentMatchesType("image/webp", ascii("RIFF\0\0\0\0WEBPVP8 "))).toBe(true);
    expect(contentMatchesType("image/webp", ascii("RIFF\0\0\0\0WAVEfmt "))).toBe(false);
    expect(contentMatchesType("application/pdf", ascii("%PDF-1.7"))).toBe(true);
    expect(contentMatchesType("application/pdf", ascii("<svg onload=alert(1)>"))).toBe(false);
    expect(contentMatchesType("image/png", bytes())).toBe(false); // too short
    expect(contentMatchesType("text/plain", ascii("anything"))).toBe(true); // download-only types
  });

  it("sanitises file names: separators, control chars, header injection, hidden files, length", () => {
    expect(sanitizeFileName("report.pdf")).toBe("report.pdf");
    expect(sanitizeFileName("../../etc/passwd")).toBe("passwd");
    expect(sanitizeFileName("C:\\Users\\me\\doc.pdf")).toBe("doc.pdf");
    expect(sanitizeFileName("dir/")).toBe("file");
    expect(sanitizeFileName("..")).toBe("file");
    expect(sanitizeFileName("a\r\nSet-Cookie: x=1.png")).toBe("a Set-Cookie: x=1.png");
    expect(sanitizeFileName('we"ird name.txt')).toBe("weird name.txt");
    expect(sanitizeFileName(".htaccess")).toBe("htaccess");
    expect(sanitizeFileName("   ")).toBe("file");
    expect(sanitizeFileName("")).toBe("file");
    const long = sanitizeFileName("x".repeat(300) + ".png");
    expect(long.length).toBeLessThanOrEqual(120);
    expect(long.endsWith(".png")).toBe(true);
    expect(sanitizeFileName("résumé 📎.pdf")).toBe("résumé 📎.pdf");
  });

  it("formats sizes", () => {
    expect(formatBytes(512)).toBe("512 B");
    expect(formatBytes(1536)).toBe("1.5 KB");
    expect(formatBytes(20 * 1024)).toBe("20 KB");
    expect(formatBytes(10 * 1024 * 1024)).toBe("10.0 MB");
  });
});
