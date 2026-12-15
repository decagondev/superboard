import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getSearchParam, setSearchParam, setSearchParams } from "./url-state";

type Call = { method: "pushState" | "replaceState"; url: string };

let calls: Call[];
let events: string[];
let href: string;

beforeEach(() => {
  calls = [];
  events = [];
  href = "http://localhost/?board=B1&task=T1&q=old";
  const win = {
    location: {
      get href() {
        return href;
      },
      get search() {
        return new URL(href).search;
      },
    },
    history: {
      pushState: (_s: unknown, _t: string, url: URL | string) => {
        calls.push({ method: "pushState", url: String(url) });
        href = String(url);
      },
      replaceState: (_s: unknown, _t: string, url: URL | string) => {
        calls.push({ method: "replaceState", url: String(url) });
        href = String(url);
      },
    },
    dispatchEvent: (e: Event) => {
      events.push(e.type);
      return true;
    },
  };
  vi.stubGlobal("window", win);
});

afterEach(() => vi.unstubAllGlobals());

describe("url-state (S18 unit)", () => {
  it("reads a single param", () => {
    expect(getSearchParam("board")).toBe("B1");
    expect(getSearchParam("nope")).toBeNull();
  });

  it("setSearchParams updates several keys in ONE history entry and preserves unrelated params", () => {
    setSearchParams({ q: "new", priority: "high,urgent", assignee: null });
    expect(calls).toHaveLength(1);
    expect(calls[0].method).toBe("pushState");
    const url = new URL(calls[0].url);
    expect(url.searchParams.get("board")).toBe("B1");
    expect(url.searchParams.get("task")).toBe("T1");
    expect(url.searchParams.get("q")).toBe("new");
    expect(url.searchParams.get("priority")).toBe("high,urgent");
    expect(events).toEqual(["superboard:urlchange"]);
  });

  it("null removes a param and replace uses replaceState (no history spam while typing)", () => {
    setSearchParams({ q: null }, { replace: true });
    expect(calls[0].method).toBe("replaceState");
    expect(new URL(calls[0].url).searchParams.has("q")).toBe(false);
    expect(new URL(calls[0].url).searchParams.get("board")).toBe("B1");
  });

  it("setSearchParam still works for a single key", () => {
    setSearchParam("task", null);
    expect(new URL(href).searchParams.has("task")).toBe(false);
    expect(new URL(href).searchParams.get("board")).toBe("B1");
  });
});
