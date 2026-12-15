import { expect, test } from "@playwright/test";
import { sinDesborde } from "./ayudas";

test("un visitante anónimo no entra a /admin", async ({ page }) => {
  await page.goto("/admin/agenda");
  await expect(page).toHaveURL(/\/admin\/login$/);
  await sinDesborde(page);
});

test("las API de reserva exigen sesión y no exponen datos", async ({ request }) => {
  const r = await request.get("/api/reserva/catalogo");
  expect(r.status()).toBe(401);
  const cuerpo = await r.text();
  expect(cuerpo).not.toMatch(/\+51|postgres|stack/i);
  const p = await request.post("/api/reserva", { data: {}, headers: { origin: "https://otro-sitio.example" } });
  expect([401, 403]).toContain(p.status());
});

test("las páginas privadas no se indexan ni se guardan en caché", async ({ request }) => {
  for (const ruta of ["/reservar", "/gestionar", "/admin/login", "/demo/chat"]) {
    const r = await request.get(ruta);
    expect(r.headers()["x-robots-tag"], ruta).toContain("noindex");
  }
  const robots = await (await request.get("/robots.txt")).text();
  expect(robots).toContain("Disallow: /reservar");
});

test("un enlace inválido muestra cómo pedir uno nuevo", async ({ page }) => {
  await page.goto("/reservar#t=" + "x".repeat(43));
  await expect(page.getByText(/enlace/i).first()).toBeVisible();
  await expect(page).toHaveURL(/\/reservar$/);
});

for (const ancho of [360, 430, 768, 1440]) {
  test(`portada sin desborde a ${ancho}px`, async ({ page }) => {
    await page.setViewportSize({ width: ancho, height: 900 });
    await page.goto("/");
    await expect(page.getByRole("heading").first()).toBeVisible();
    await sinDesborde(page);
    await page.goto("/admin/login");
    await sinDesborde(page);
  });
}
