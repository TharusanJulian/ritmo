import { randomUUID } from "node:crypto";

import { expect, test } from "@playwright/test";

import { auditAccessibility } from "./accessibility-audit";
import { loadTrainingE2EEnvironment } from "./environment";
import { waitForMagicLink } from "./local-mail";

const environment = loadTrainingE2EEnvironment();

test("@starter a new account starts from a ready-made plan and can edit it", async ({ page, request }) => {
  test.setTimeout(120_000);
  const email = `starter-${randomUUID()}@example.com`;
  await page.goto("/login");
  await page.getByLabel("Email address").fill(email);
  await page.getByRole("button", { name: "Send sign-in link" }).click();
  await expect(page.getByRole("status")).toHaveText("If the address can sign in, a link will arrive shortly.");
  await page.goto(await waitForMagicLink(email, request, environment.mailpitUrl, environment.webEnvironment.NEXT_PUBLIC_SUPABASE_URL));
  await expect(page).toHaveURL(`${environment.baseURL}/`);

  await page.goto("/training/programs");
  await expect(page.getByRole("heading", { name: "Start from a ready-made plan" })).toBeVisible();
  await auditAccessibility(page, "Ready-made plans for an account without programs");

  await page.getByRole("article", { name: "Full body, 3 days" }).getByRole("button", { name: "Use this plan" }).click();
  await expect(page).toHaveURL(/\/training\/programs\/[0-9a-f-]{36}$/);
  await expect(page.getByLabel("Program name")).toHaveValue("Full body, 3 days");
  await expect(page.getByRole("group", { name: "Session 3" })).toBeVisible();

  await page.goto("/training/programs");
  await expect(page.getByRole("link", { name: /Full body, 3 days/ })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Start from a ready-made plan" })).toHaveCount(0);
});
