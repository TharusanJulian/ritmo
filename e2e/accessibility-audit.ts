import axe from "axe-core";
import { expect, type Page } from "@playwright/test";

const wcagTags = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];

export async function auditAccessibility(page: Page, viewName: string) {
  await page.addScriptTag({ content: axe.source });
  const violations = await page.evaluate(async (tags) => {
    const axeApi = (window as unknown as Window & { axe: typeof import("axe-core") }).axe;
    const results = await axeApi.run(document, { runOnly: { type: "tag", values: tags } });
    return results.violations.map((violation) => ({
      id: violation.id,
      impact: violation.impact,
      help: violation.help,
      nodes: violation.nodes.map((node) => ({
        summary: node.failureSummary,
        targets: node.target,
      })),
    }));
  }, wcagTags);

  expect(violations, `${viewName} has WCAG 2.2 A/AA violations`).toEqual([]);
}
