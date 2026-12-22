import { randomUUID } from "node:crypto";

import { expect, test, type Page } from "@playwright/test";

import { auditAccessibility } from "./accessibility-audit";
import { loadTrainingE2EEnvironment } from "./environment";
import { waitForMagicLink } from "./local-mail";

const environment = loadTrainingE2EEnvironment();

async function foodRequest<T>(page: Page, path: string, payload: Record<string, unknown>): Promise<T> {
  const response = await page.evaluate(async ({ requestPath, body }) => {
    const result = await fetch(requestPath, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    return { status: result.status, body: await result.text() };
  }, { requestPath: path, body: payload });
  expect(response.status, `${path}: ${response.body}`).toBeGreaterThanOrEqual(200);
  expect(response.status, `${path}: ${response.body}`).toBeLessThan(300);
  return JSON.parse(response.body) as T;
}

async function expectNoHorizontalOverflow(page: Page) {
  const dimensions = await page.evaluate(() => ({
    viewport: document.documentElement.clientWidth,
    content: document.documentElement.scrollWidth,
  }));
  expect(dimensions.content, `horizontal overflow at ${dimensions.viewport}px`).toBeLessThanOrEqual(dimensions.viewport + 1);
}

test("@a11y-food pantry and meal logging remain usable at 320px and 390px", async ({ page, request }) => {
  test.setTimeout(120_000);
  const foodName = `A11y oats ${randomUUID().slice(0, 8)}`;
  const mealName = `A11y breakfast ${randomUUID().slice(0, 8)}`;
  const email = `a11y-food-${randomUUID()}@example.com`;
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/login");
  await page.getByLabel("Email address").fill(email);
  await page.getByRole("button", { name: "Send sign-in link" }).click();
  await expect(page.getByRole("status")).toHaveText("If the address can sign in, a link will arrive shortly.");
  const magicLink = await waitForMagicLink(email, request, environment.mailpitUrl, environment.webEnvironment.NEXT_PUBLIC_SUPABASE_URL);
  await page.goto(magicLink);
  await expect(page).toHaveURL(`${environment.baseURL}/`);
  // On a phone the secondary links live behind the More button of the bottom bar.
  await page.getByRole("button", { name: "More" }).click();
  await expect(page.getByRole("link", { name: "Food", exact: true })).toBeVisible();

  const today = await page.evaluate(() => {
    const date = new Date();
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
  });
  const food = await foodRequest<{ id: string }>(page, "/api/food/items", { name: foodName, canonical_unit: "g" });
  const plan = await foodRequest<{ id: string }>(page, "/api/food/plans", { start_date: today, end_date: today });
  const slot = await foodRequest<{ id: string }>(page, `/api/food/plans/${plan.id}/slots`, { slot_date: today, name: mealName, position: 0 });
  await foodRequest(page, `/api/food/plans/${plan.id}/slots/${slot.id}/items`, { food_item_id: food.id, quantity: 200 });
  await foodRequest(page, "/api/food/pantry-lots", {
    food_item_id: food.id, quantity: 50, location: "fridge", section: "Breakfast shelf", purchased_on: today, expires_on: null,
  });

  const pantryResponsePromise = page.waitForResponse((response) => {
    const url = new URL(response.url());
    return url.pathname === "/api/food/pantry" && url.searchParams.has("as_of");
  });
  await page.goto("/food");
  const pantryResponse = await pantryResponsePromise;
  const pantryBody = await pantryResponse.text();
  expect(pantryResponse.ok(), `Pantry request failed (${pantryResponse.status()}): ${pantryBody}`).toBe(true);
  await expect(page.getByRole("heading", { name: "Food", level: 1 })).toBeVisible();
  await expect(page.getByRole("region", { name: "Pantry inventory" })).toContainText(foodName);
  await auditAccessibility(page, "Food workspace at 390px");
  await page.setViewportSize({ width: 320, height: 800 });
  await expectNoHorizontalOverflow(page);
  await auditAccessibility(page, "Food workspace at 320px");

  await page.getByRole("tab", { name: "Shopping" }).click();
  const purchaseTrigger = page.getByRole("button", { name: `Record purchase for ${foodName}` });
  await purchaseTrigger.focus();
  await page.keyboard.press("Enter");
  const quantity = page.getByRole("spinbutton", { name: "Quantity purchased (g)" });
  const purchaseForm = page.locator("form").filter({ has: quantity });
  await expect(quantity).toBeVisible();
  await auditAccessibility(page, "Shopping purchase form at 320px");
  await quantity.fill("125");
  await purchaseForm.getByLabel("Storage location").selectOption("cupboard");
  await page.route("**/api/food/pantry-lots", (route) => route.fulfill({
    status: 503,
    contentType: "application/json",
    body: JSON.stringify({ detail: "Purchase service unavailable." }),
  }));
  await purchaseForm.getByRole("button", { name: "Save purchase" }).click();
  await expect(purchaseForm.getByRole("alert")).toBeVisible();
  await expect(quantity).toHaveValue("125");
  await expect(purchaseForm.getByRole("button", { name: "Save purchase" })).toBeEnabled();
  await auditAccessibility(page, "Purchase form recovery at 320px");
  await page.unroute("**/api/food/pantry-lots");
  await purchaseForm.getByRole("button", { name: "Save purchase" }).click();
  await expect(page.getByRole("status").filter({ hasText: `${foodName} purchase recorded and pantry updated.` })).toBeVisible();

  await page.getByRole("tab", { name: "Plan" }).click();
  const logMeal = page.getByRole("button", { name: "Log meal" });
  await logMeal.focus();
  await page.keyboard.press("Enter");
  const dialog = page.getByRole("dialog", { name: `Log ${mealName}` });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole("spinbutton", { name: `${foodName} eaten (g)` })).toBeFocused();
  await auditAccessibility(page, "Meal confirmation dialog at 320px");
  await dialog.getByRole("button", { name: "Preview pantry changes" }).click();
  await expect(dialog.getByRole("region", { name: "Pantry change preview" })).toBeVisible();
  await auditAccessibility(page, "Meal review and confirmation at 320px");
  await page.setViewportSize({ width: 390, height: 844 });
  await auditAccessibility(page, "Meal review and confirmation at 390px");
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(logMeal).toBeFocused();
  await expectNoHorizontalOverflow(page);
});
