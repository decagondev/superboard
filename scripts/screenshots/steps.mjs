import { pinDates } from "./lib.mjs";

/** Declarative step interpreter. A step is an object with exactly one known key. */

/** Turns a locator description into a Playwright locator. */
export function locate(page, spec) {
  if (typeof spec === "string") return page.locator(spec);
  if (spec.role) return page.getByRole(spec.role, spec.name ? { name: spec.name, exact: spec.exact ?? false } : undefined).nth(spec.nth ?? 0);
  if (spec.label) return page.getByLabel(spec.label, { exact: spec.exact ?? false }).nth(spec.nth ?? 0);
  if (spec.placeholder) return page.getByPlaceholder(spec.placeholder).nth(spec.nth ?? 0);
  if (spec.text) return page.getByText(spec.text, { exact: spec.exact ?? false }).nth(spec.nth ?? 0);
  if (spec.selector) return page.locator(spec.selector).nth(spec.nth ?? 0);
  throw new Error(`Cannot locate: ${JSON.stringify(spec)}`);
}

async function centre(locator) {
  await locator.scrollIntoViewIfNeeded();
  const box = await locator.boundingBox();
  if (!box) throw new Error("Element has no bounding box");
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

/** Runs a step and, on failure, names the step so a broken manifest entry is easy to find. */
export async function runStep(page, step, env) {
  try {
    return await runStepUnsafe(page, step, env);
  } catch (err) {
    throw new Error(`step ${JSON.stringify(step)} failed: ${String(err.message).split("\n")[0]}`);
  }
}

async function runStepUnsafe(page, step, { baseUrl, setViewport, pinnedDate }) {
  if ("goto" in step) return page.goto(new URL(step.goto, baseUrl).toString(), { waitUntil: "networkidle" });
  if ("click" in step) return locate(page, step.click).click();
  if ("fill" in step) return locate(page, step.fill.target).fill(step.fill.value);
  if ("press" in step) return page.keyboard.press(step.press);
  if ("hover" in step) return locate(page, step.hover).hover();
  if ("wait" in step) return page.waitForTimeout(step.wait);
  if ("waitFor" in step) return locate(page, step.waitFor).first().waitFor({ state: "visible", timeout: 15000 });
  if ("scrollTo" in step) return locate(page, step.scrollTo).scrollIntoViewIfNeeded();
  if ("viewport" in step) return setViewport(step.viewport);
  if ("evaluate" in step) return page.evaluate(step.evaluate);
  if ("dragHold" in step) {
    // Picks a card up and leaves it hovering over the target, so the screenshot shows the drag in progress.
    const from = await centre(locate(page, step.dragHold.from));
    const to = await centre(locate(page, step.dragHold.to));
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move(from.x + 12, from.y + 12, { steps: 4 }); // clears dnd-kit's 6px activation distance
    await page.mouse.move(to.x, to.y, { steps: 18 });
    return page.waitForTimeout(250);
  }
  if ("mouseUp" in step) return page.mouse.up();
  if ("focus" in step) return locate(page, step.focus).focus();
  if ("upload" in step) return locate(page, step.upload.target).setInputFiles(step.upload.files);
  // Fake a server failure for matching requests (to show the error toast and the rollback).
  if ("failRoute" in step) {
    return page.route(step.failRoute.pattern, (route) => route.fulfill({ status: step.failRoute.status ?? 500, contentType: "application/json", body: JSON.stringify({ error: "Simulated server error" }) }));
  }
  // Serve a canned body for matching requests (to show how the UI copes with unexpected data).
  if ("fulfillRoute" in step) {
    return page.route(step.fulfillRoute.pattern, (route) => route.fulfill({ status: step.fulfillRoute.status ?? 200, contentType: "application/json", body: JSON.stringify(step.fulfillRoute.json) }));
  }
  // Serve the real response, with every timestamp pinned to one fixed instant (so the image is the same
  // tomorrow). The data, ids and everything else are the real ones.
  if ("pinDates" in step) {
    return page.route(step.pinDates, async (route) => {
      const res = await route.fetch();
      let body;
      try {
        body = await res.json();
      } catch {
        return route.fulfill({ response: res });
      }
      return route.fulfill({ status: res.status(), contentType: "application/json", body: JSON.stringify(pinDates(body, pinnedDate)) });
    });
  }
  throw new Error(`Unknown step: ${JSON.stringify(step)}`);
}
