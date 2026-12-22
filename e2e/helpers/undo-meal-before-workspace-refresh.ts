import { expect, type Locator, type Page, type Request, type Response } from "@playwright/test";

/** What the page asked the food service for, in order and with the time since the helper started. Paths only, never query or body. */
function watchFoodRequests(page: Page): { lines(): string[]; stop(): void } {
  const started = Date.now();
  const lines: string[] = [];
  const note = (url: string, text: string) => {
    const { pathname } = new URL(url);
    if (pathname.startsWith("/api/food/") && lines.length < 120) lines.push(`${((Date.now() - started) / 1000).toFixed(1)}s ${text} ${pathname}`);
  };
  const onRequest = (request: Request) => note(request.url(), `> ${request.method()}`);
  const onResponse = (response: Response) => note(response.url(), `< ${response.status()} ${response.request().method()}`);
  const onFailed = (request: Request) => note(request.url(), `x ${request.method()} (${request.failure()?.errorText ?? "failed"})`);
  page.on("request", onRequest);
  page.on("response", onResponse);
  page.on("requestfailed", onFailed);
  return {
    lines: () => [...lines],
    stop: () => {
      page.off("request", onRequest);
      page.off("response", onResponse);
      page.off("requestfailed", onFailed);
    },
  };
}

export async function undoMealBeforeWorkspaceRefresh(
  page: Page,
  savedMeal: Locator,
  pantryItem: Locator,
  options: { pantryTimeoutMs?: number; openPantry?: () => Promise<void> } = {},
): Promise<void> {
  const watch = watchFoodRequests(page);
  try {
    await observeUndo(page, savedMeal, pantryItem, watch, options);
  } finally {
    watch.stop();
  }
}

async function observeUndo(
  page: Page,
  savedMeal: Locator,
  pantryItem: Locator,
  watch: { lines(): string[] },
  options: { pantryTimeoutMs?: number; openPantry?: () => Promise<void> },
): Promise<void> {
  let releaseFoodItems = () => {};
  let finishFoodItems = () => {};
  let foodItemsHeld = false;
  // Both routes are installed once, before anything is clicked, and stay installed until the page closes. A route that
  // removes itself (`times`), is added while the app is sending requests, or is taken away with page.unroute changes
  // Playwright's request interception mid-flight, and a request that starts in that moment is left waiting for ever (the
  // flaky "pantry refresh was not requested" failure, which also happens against a plain local server). The flags below
  // decide what each route does, so the interception itself never changes.
  let finished = false;
  let undoSeen = false;
  let armed = false;
  let gateTaken = false;
  let pantryRequest: Promise<Request> | undefined;
  const foodItemsGate = new Promise<void>((resolve) => { releaseFoodItems = resolve; });
  const foodItemsFinished = new Promise<void>((resolve) => { finishFoodItems = resolve; });
  const foodItemsRoute = /\/api\/food\/items(?:\?.*)?$/;
  const undoRoute = /\/api\/food\/consumptions\/[^/]+\/undo$/;

  await page.route(foodItemsRoute, async (itemsRoute) => {
    // Earlier refreshes have already issued their items request: only the first one after a successful undo is held.
    if (finished || !armed || gateTaken) return itemsRoute.continue();
    gateTaken = true;
    const response = await itemsRoute.fetch();
    foodItemsHeld = true;
    await foodItemsGate;
    try {
      await itemsRoute.fulfill({ response });
    } finally {
      finishFoodItems();
    }
  });

  await page.route(undoRoute, async (route) => {
    if (finished || undoSeen) return route.continue();
    undoSeen = true;
    const undoResponse = await route.fetch();
    expect(undoResponse.ok(), "Undo mutation must succeed before the refresh gate").toBe(true);
    pantryRequest = page.waitForRequest((request) =>
      request.method() === "GET" && new URL(request.url()).pathname === "/api/food/pantry",
    // No timeout of its own: the refresh is held behind the gate above, so a
    // clock that starts here would also count the time spent waiting for it.
    { timeout: 0 });
    // Keep cleanup failures from producing an unhandled rejection.
    void pantryRequest.catch(() => {});
    // Arm the gate before the app can receive the undo response.
    armed = true;
    await route.fulfill({ response: undoResponse });
  });

  try {
    await savedMeal.getByRole("button", { name: "Undo meal" }).click();
    await savedMeal.getByRole("button", { name: "Confirm undo" }).click();
    await expect.poll(() => foodItemsHeld).toBe(true);
    await expect(savedMeal).toContainText("Undone");
    // The Pantry tab is not mounted next to Recent meals, so the pantry is read when it is opened.
    await options.openPantry?.();
  } finally {
    releaseFoodItems();
    if (foodItemsHeld) await foodItemsFinished;
  }

  try {
    if (!pantryRequest) throw new Error("The undo refresh was not observed.");
    const observed = await withTimeout(pantryRequest, options.pantryTimeoutMs ?? 45_000, () =>
      `The pantry refresh was not requested after undo. Food requests seen since the helper started:\n${watch.lines().join("\n") || "(none)"}`);
    const response = await observed.response();
    if (!response) throw new Error("The pantry refresh did not receive a response.");
    const body = await response.text();
    expect(response.ok(), `Pantry refresh failed (${response.status()}): ${body}`).toBe(true);
    await expect(pantryItem, `Pantry refresh returned: ${body}`).toContainText("5 g");
  } finally {
    finished = true;
  }
}

// The window starts when the gate opens, not when the request listener was set.
async function withTimeout<T>(work: Promise<T>, milliseconds: number, message: () => string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const expired = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(message())), milliseconds);
  });
  try {
    return await Promise.race([work, expired]);
  } finally {
    clearTimeout(timer);
  }
}
