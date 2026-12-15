import { describe, expect, it } from "vitest";
import { formatRelativeTime } from "./relative-time";

const now = new Date("2026-12-14T12:00:00.000Z");
const ago = (ms: number) => new Date(now.getTime() - ms).toISOString();

describe("formatRelativeTime (S17 unit)", () => {
  it("formats minutes, hours and days", () => {
    expect(formatRelativeTime(ago(5_000), now)).toBe("just now");
    expect(formatRelativeTime(ago(59_999), now)).toBe("just now");
    expect(formatRelativeTime(ago(60_000), now)).toBe("1m ago");
    expect(formatRelativeTime(ago(59 * 60_000), now)).toBe("59m ago");
    expect(formatRelativeTime(ago(3 * 3_600_000), now)).toBe("3h ago");
    expect(formatRelativeTime(ago(2 * 86_400_000 + 5), now)).toBe("2d ago");
  });

  it("falls back to a date after a week and tolerates clock skew / bad input", () => {
    expect(formatRelativeTime(ago(8 * 86_400_000), now)).toMatch(/2026/);
    expect(formatRelativeTime(new Date(now.getTime() + 30_000).toISOString(), now)).toBe("just now");
    expect(formatRelativeTime("not-a-date", now)).toBe("");
  });
});
