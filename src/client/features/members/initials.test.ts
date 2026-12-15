import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { avatarColor, initials } from "./initials";
import { Avatar } from "./Avatar";

describe("avatar helpers (S16 unit)", () => {
  it("derives up to two uppercase initials", () => {
    expect(initials("Ada Lovelace")).toBe("AL");
    expect(initials("  grace   brewster  hopper ")).toBe("GH");
    expect(initials("madonna")).toBe("M");
    expect(initials("")).toBe("?");
    expect(initials(null)).toBe("?");
    expect(initials("élan vital")).toBe("ÉV");
    expect(initials("😀 Smile")).toBe("😀S");
  });

  it("gives each user a stable colour from the palette", () => {
    expect(avatarColor("user-1")).toBe(avatarColor("user-1"));
    expect(avatarColor("user-1")).toMatch(/^#[0-9a-f]{6}$/);
    const colours = new Set(["a", "b", "c", "d", "e", "f", "g", "h", "i", "j"].map(avatarColor));
    expect(colours.size).toBeGreaterThan(1);
  });

  it("colours an avatar from the name, not the id, so it is stable across databases", () => {
    const a = renderToStaticMarkup(Avatar({ userId: "random-id-1", name: "Ada Lovelace" }));
    const b = renderToStaticMarkup(Avatar({ userId: "another-random-id", name: "Ada Lovelace" }));
    const colour = (html: string) => /background-color:\s*(#[0-9a-f]{6})/i.exec(html)?.[1];
    expect(colour(a)).toBeDefined();
    expect(colour(a)).toBe(colour(b));
    expect(colour(a)).toBe(avatarColor("Ada Lovelace"));
  });

  it("renders initials and escapes hostile names", () => {
    const html = renderToStaticMarkup(Avatar({ userId: "u1", name: "Ada Lovelace" }));
    expect(html).toContain("AL");
    expect(html).toContain('title="Ada Lovelace"');
    const bad = renderToStaticMarkup(Avatar({ userId: "u2", name: '"><img src=x>' }));
    expect(bad).not.toContain("<img");
  });
});
