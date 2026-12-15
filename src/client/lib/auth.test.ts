import { describe, expect, it } from "vitest";
import { isPlatformAdmin } from "./auth";

describe("isPlatformAdmin", () => {
  it("is true only for the exact role \"admin\"", () => {
    expect(isPlatformAdmin({ role: "admin" })).toBe(true);
    for (const role of ["user", "Admin", "ADMIN", "administrator", "", null, undefined]) {
      expect(isPlatformAdmin({ role }), String(role)).toBe(false);
    }
  });
  it("is false when there is no user at all (signed out)", () => {
    expect(isPlatformAdmin(null)).toBe(false);
    expect(isPlatformAdmin(undefined)).toBe(false);
  });
});
