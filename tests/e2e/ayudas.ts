import { expect, type Page } from "@playwright/test";

/** La página no debe desbordar horizontalmente. */
export async function sinDesborde(page: Page) {
  const r = await page.evaluate(() => ({ ancho: document.documentElement.scrollWidth, vista: window.innerWidth }));
  expect(r.ancho, `desborde horizontal: ${r.ancho}px en ${r.vista}px`).toBeLessThanOrEqual(r.vista + 1);
}
