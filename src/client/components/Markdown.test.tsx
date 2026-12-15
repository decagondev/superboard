import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { Markdown } from "./Markdown";

const render = (md: string) => renderToStaticMarkup(<Markdown>{md}</Markdown>);

describe("Markdown (S13 XSS regression)", () => {
  it("renders basic formatting", () => {
    const html = render("# Title\n\n**bold** and `code`\n\n- one\n- two");
    expect(html).toContain("<h1");
    expect(html).toContain("<strong>bold</strong>");
    expect(html).toContain("<code");
    expect(html).toContain("<li>one</li>");
  });

  it("never emits raw HTML elements from user input", () => {
    const html = render('<script>alert(1)</script><img src=x onerror="alert(2)"><b onclick="x()">hi</b>');
    expect(html).not.toContain("<script");
    expect(html).not.toContain("<img");
    expect(html).not.toContain("<b ");
    // shown as inert, escaped text instead of being parsed
    expect(html).toContain("&lt;img");
    expect(html).toContain("&lt;script&gt;");
  });

  it("strips javascript: URLs and hardens external links", () => {
    const bad = render("[click](javascript:alert(1))");
    expect(bad).not.toContain("javascript:");
    const good = render("[docs](https://example.com)");
    expect(good).toContain('href="https://example.com"');
    expect(good).toContain('target="_blank"');
    expect(good).toContain("noopener");
  });
});
