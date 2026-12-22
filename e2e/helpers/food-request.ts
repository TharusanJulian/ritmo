import { expect, type Page } from "@playwright/test";

export async function foodRequest<T>(
  page: Page,
  method: "POST" | "DELETE",
  path: string,
  payload?: Record<string, unknown>,
): Promise<T> {
  const result = await page.evaluate(async ({ requestMethod, requestPath, requestBody }) => {
    const response = await fetch(requestPath, {
      method: requestMethod,
      headers: requestBody ? { "Content-Type": "application/json" } : undefined,
      body: requestBody ? JSON.stringify(requestBody) : undefined,
    });
    return { status: response.status, body: await response.text() };
  }, { requestMethod: method, requestPath: path, requestBody: payload ?? null });

  expect(result.status, `${method} ${path}: ${result.body}`).toBeGreaterThanOrEqual(200);
  expect(result.status, `${method} ${path}: ${result.body}`).toBeLessThan(300);
  return result.body ? JSON.parse(result.body) as T : undefined as T;
}
