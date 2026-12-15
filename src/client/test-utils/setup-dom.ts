/**
 * Import this at the top of any `// @vitest-environment jsdom` test:
 *   import "@/test-utils/setup-dom";
 * It registers jest-dom matchers (toBeInTheDocument, toHaveFocus, ...) and unmounts rendered
 * trees after each test, because Vitest does not expose globals for Testing Library to hook.
 */
import "@testing-library/jest-dom/vitest";
import { cleanup } from "@testing-library/react";
import { afterEach } from "vitest";

afterEach(() => cleanup());
