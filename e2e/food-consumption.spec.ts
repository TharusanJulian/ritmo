import { randomUUID } from "node:crypto";

import { expect, test } from "@playwright/test";

import { loadTrainingE2EEnvironment } from "./environment";
import { waitForMagicLink } from "./local-mail";
import { foodRequest } from "./helpers/food-request";
import { undoMealBeforeWorkspaceRefresh } from "./helpers/undo-meal-before-workspace-refresh";

const foodEnvironment = loadTrainingE2EEnvironment();

function nextCalendarDay(date: string): string {
  const value = new Date(`${date}T00:00:00.000Z`);
  value.setUTCDate(value.getUTCDate() + 1);
  return value.toISOString().slice(0, 10);
}

function previousCalendarDay(date: string): string {
  const value = new Date(`${date}T00:00:00.000Z`);
  value.setUTCDate(value.getUTCDate() - 1);
  return value.toISOString().slice(0, 10);
}

test("@food logs actual meals and reconciles pantry stock from a saved snapshot", async ({ page, request }) => {
  test.setTimeout(180_000);
  await page.clock.install({ time: new Date() });
  const email = `food-consumption-e2e-${randomUUID()}@example.com`;
  const mealName = `E2E dinner ${randomUUID().slice(0, 8)}`;
  const foodName = `E2E lentils ${randomUUID().slice(0, 8)}`;
  const failedFoodRequests: string[] = [];
  const pageErrors: string[] = [];

  page.on("response", (response) => {
    const url = new URL(response.url());
    if (url.pathname.startsWith("/api/food/") && response.status() >= 400) {
      failedFoodRequests.push(`${response.status()} ${url.pathname}`);
    }
  });
  page.on("requestfailed", (browserRequest) => {
    const url = new URL(browserRequest.url());
    if (url.pathname.startsWith("/api/food/")) {
      failedFoodRequests.push(`request failed ${url.pathname}: ${browserRequest.failure()?.errorText ?? "unknown"}`);
    }
  });
  page.on("pageerror", (error) => pageErrors.push(error.message));

  await test.step("sign in through local Supabase Auth and Mailpit", async () => {
    await page.goto("/login");
    await page.getByLabel("Email address").fill(email);
    await page.getByRole("button", { name: "Send sign-in link" }).click();
    await expect(page.getByRole("status")).toHaveText("If the address can sign in, a link will arrive shortly.");

    const magicLink = await waitForMagicLink(
      email,
      request,
      foodEnvironment.mailpitUrl,
      foodEnvironment.webEnvironment.NEXT_PUBLIC_SUPABASE_URL,
    );
    const callbackTarget = new URL(magicLink).searchParams.get("redirect_to");
    expect(callbackTarget).toBe(`${foodEnvironment.baseURL}/auth/callback`);
    await page.goto(magicLink);
    await expect(page).toHaveURL(`${foodEnvironment.baseURL}/`);
  });

  const today = await page.evaluate(() => {
    const todayDate = new Date();
    return `${todayDate.getFullYear()}-${String(todayDate.getMonth() + 1).padStart(2, "0")}-${String(todayDate.getDate()).padStart(2, "0")}`;
  });
  const dates = { today, tomorrow: nextCalendarDay(today) };
  const food = await foodRequest<{ id: string }>(page, "POST", "/api/food/items", {
    name: foodName,
    canonical_unit: "g",
  });
  const plan = await foodRequest<{ id: string }>(page, "POST", "/api/food/plans", {
    start_date: dates.today,
    end_date: dates.today,
  });
  const slot = await foodRequest<{ id: string }>(page, "POST", `/api/food/plans/${plan.id}/slots`, {
    slot_date: dates.today,
    name: mealName,
    position: 0,
  });
  await foodRequest(page, "POST", `/api/food/plans/${plan.id}/slots/${slot.id}/items`, {
    food_item_id: food.id,
    quantity: 4,
  });
  await foodRequest(page, "POST", "/api/food/pantry-lots", {
    food_item_id: food.id,
    quantity: 5,
    location: "fridge",
    section: "E2E shelf",
    purchased_on: dates.today,
    expires_on: null,
  });
  const futurePlan = await foodRequest<{ id: string }>(page, "POST", "/api/food/plans", {
    start_date: dates.tomorrow,
    end_date: dates.tomorrow,
  });
  await foodRequest(page, "POST", `/api/food/plans/${futurePlan.id}/slots`, {
    slot_date: dates.tomorrow,
    name: "Future E2E meal",
    position: 0,
  });

  await page.goto("/plan");
  const week = page.getByRole("region", { name: "This week" });
  await expect(week.getByRole("link", { name: mealName, exact: true })).toHaveAttribute("href", "/food?tab=plan");

  await test.step("future meals cannot be logged early", async () => {
    await page.goto("/food?tab=plan");
    await expect(page.getByRole("heading", { name: "Food", level: 1 })).toBeVisible();
    // Initial readiness includes the plan detail and cold-compiled shopping request.
    await expect(page.getByLabel("Saved plans")).toHaveValue(plan.id, { timeout: 45_000 });
    await expect(page.getByRole("button", { name: "Log meal" })).toBeVisible();

    await page.getByLabel("Saved plans").selectOption(futurePlan.id);
    await expect(page.getByText("Future E2E meal")).toBeVisible();
    await expect(page.getByRole("button", { name: "Log meal" })).toHaveCount(0);
    await page.getByLabel("Saved plans").selectOption(plan.id);
  });

  await test.step("review and confirm the actual amount, including a pantry shortfall", async () => {
    await page.getByRole("button", { name: "Log meal" }).click();
    let dialog = page.getByRole("dialog", { name: `Log ${mealName}` });
    await expect(dialog).toBeVisible();
    await page.keyboard.press("Shift+Tab");
    expect(await dialog.evaluate((element) => element.contains(document.activeElement))).toBe(true);
    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Log meal" })).toBeFocused();
    await page.getByRole("button", { name: "Log meal" }).click();
    dialog = page.getByRole("dialog", { name: `Log ${mealName}` });
    await expect(dialog).toBeVisible();
    await dialog.getByLabel(`${foodName} eaten (g)`).fill("8");
    await dialog.getByRole("button", { name: "Preview pantry changes" }).click();

    const review = dialog.getByRole("region", { name: "Pantry change preview" });
    await expect(review).toContainText("5 g from fridge · E2E shelf");
    await expect(review).toContainText("3 g was not tracked in your pantry; the full amount eaten will still be logged.");
    await page.clock.setFixedTime(new Date(`${previousCalendarDay(dates.today)}T12:00:00`));
    await dialog.getByRole("button", { name: "Confirm meal" }).click();
    await expect(dialog.getByRole("alert")).toHaveText("This meal is dated in the future. Update the meal date before logging it.");
    await expect(dialog.getByRole("button", { name: "Confirm meal" })).toHaveCount(0);
    await page.clock.setFixedTime(new Date(`${dates.today}T12:00:00`));
    await dialog.getByRole("button", { name: "Preview pantry changes" }).click();
    await expect(dialog.getByRole("button", { name: "Confirm meal" })).toBeVisible();

    await dialog.getByRole("button", { name: "Confirm meal" }).click();
    const recentMeals = page.getByRole("region", { name: "Recent meals" });
    const savedMeal = recentMeals.locator("article").filter({ hasText: mealName });
    await expect(savedMeal).toContainText("8 g eaten");
    await expect(savedMeal).toContainText("3 g was not tracked in pantry.");
    await page.getByRole("tab", { name: "Pantry" }).click();
    await expect(page.getByRole("region", { name: "Pantry inventory" }).locator("li").filter({ hasText: foodName })).toHaveCount(0);
  });

  await test.step("reload and reopen the saved snapshot without changing stock", async () => {
    await page.goto("/food?tab=plan");
    const savedMeal = page.getByRole("region", { name: "Recent meals" }).locator("article").filter({ hasText: mealName });
    await expect(savedMeal).toContainText("8 g eaten");
    await page.getByRole("button", { name: "Log meal" }).click();
    const repeatedLog = page.getByRole("dialog", { name: `Update ${mealName}` });
    await expect(repeatedLog).toBeVisible();
    await expect(repeatedLog.getByLabel(`${foodName} eaten (g)`)).toHaveValue("8.0");
    await repeatedLog.getByRole("button", { name: "Cancel" }).click();
    await expect(repeatedLog).toHaveCount(0);
    await savedMeal.getByRole("button", { name: "Edit meal" }).click();
    const dialog = page.getByRole("dialog", { name: `Update ${mealName}` });
    await expect(dialog).toBeVisible();
    await dialog.getByRole("button", { name: "Cancel" }).click();
    await expect(dialog).toHaveCount(0);
    await page.getByRole("tab", { name: "Pantry" }).click();
    await expect(page.getByRole("region", { name: "Pantry inventory" }).locator("li").filter({ hasText: foodName })).toHaveCount(0);
  });

  await test.step("correct and undo the snapshot after its source plan is deleted", async () => {
    await foodRequest(page, "DELETE", `/api/food/plans/${plan.id}`);
    await page.goto("/food?tab=plan");
    const recentMeals = page.getByRole("region", { name: "Recent meals" });
    const savedMeal = recentMeals.locator("article").filter({ hasText: mealName });
    await expect(savedMeal).toContainText("8 g eaten");

    await savedMeal.getByRole("button", { name: "Edit meal" }).click();
    const dialog = page.getByRole("dialog", { name: `Update ${mealName}` });
    await dialog.getByLabel(`${foodName} eaten (g)`).fill("2");
    await dialog.getByRole("button", { name: "Preview pantry changes" }).click();
    await expect(dialog.getByRole("region", { name: "Pantry change preview" })).toContainText("2 g from fridge · E2E shelf");
    await dialog.getByRole("button", { name: "Confirm meal" }).click();
    await expect(savedMeal).toContainText("2 g eaten");
    const inventory = page.getByRole("region", { name: "Pantry inventory" });
    const openTab = (name: "Plan" | "Pantry") => page.getByRole("tab", { name }).click();
    await openTab("Pantry");
    await expect(inventory.locator("li").filter({ hasText: foodName })).toContainText("3 g");
    await openTab("Plan");

    await undoMealBeforeWorkspaceRefresh(page, savedMeal, inventory.locator("li").filter({ hasText: foodName }), {
      openPantry: () => openTab("Pantry"),
    });
    await openTab("Plan");
    await expect(savedMeal).toContainText("2 g eaten");

    await savedMeal.getByRole("button", { name: "Record meal again" }).click();
    const relog = page.getByRole("dialog", { name: `Record ${mealName} again` });
    await expect(relog).toBeVisible();
    const previewResponsePromise = page.waitForResponse((response) =>
      new URL(response.url()).pathname === "/api/food/consumptions/preview"
      && response.request().method() === "POST");
    await relog.getByRole("button", { name: "Preview pantry changes" }).click();
    const previewResponse = await previewResponsePromise;
    const previewBody = await previewResponse.text();
    expect(previewResponse.ok(), `Re-record preview failed (${previewResponse.status()}): ${previewBody}`).toBe(true);
    await expect(relog.getByRole("region", { name: "Pantry change preview" }),
      `Re-record preview: ${previewBody}; dialog: ${await relog.innerText()}`).toBeVisible();
    await relog.getByRole("button", { name: "Confirm meal" }).click();
    await expect(savedMeal).not.toContainText("Undone");
    await expect(savedMeal).toContainText("2 g eaten");
    await openTab("Pantry");
    await expect(inventory.locator("li").filter({ hasText: foodName })).toContainText("3 g");
  });

  expect(failedFoodRequests).toEqual([]);
  expect(pageErrors).toEqual([]);
});
