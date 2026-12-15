import { expect, test } from "@playwright/test";
import { sinDesborde } from "./ayudas";

// Recorrido completo con el simulador: no usa credenciales de Meta ni envía mensajes reales.
test("de /demo/chat a la tarjeta final", async ({ page }, info) => {
  const escritorio = info.project.name.startsWith("escritorio");
  const cliente = escritorio ? { numero: "+51900000002", nombre: "Lucía" } : { numero: "+51900000001", nombre: "Andrés" };

  await page.goto("/demo/chat");
  await page.getByRole("combobox").selectOption(cliente.numero);
  await page.getByRole("button", { name: "Reiniciar conversación" }).click();
  await sinDesborde(page);

  await page.getByRole("button", { name: "Hola, quiero agendar una cita" }).click();
  await page.getByRole("button", { name: "Agendar cita" }).last().click();
  const enlace = page.getByRole("link", { name: /Agendar mi cita/ }).last();
  await expect(enlace).toBeVisible();
  const href = await enlace.getAttribute("href");
  expect(href).toMatch(/\/reservar#t=[A-Za-z0-9_-]{43}$/); // token en el fragmento
  await enlace.click();

  // Paso 1: barbero
  await expect(page).toHaveURL(/\/reservar$/); // el token se retira de la barra de direcciones
  await page.getByRole("button", { name: /: Brayan$/ }).click();
  await sinDesborde(page);
  await page.getByRole("button", { name: "Elegir a Brayan" }).click();

  // Paso 2: servicio con precio en el botón
  await page.getByRole("button", { name: /Corte y barba/ }).click();
  await page.getByRole("button", { name: "Continuar · S/ 35.00" }).click();

  // Paso 3: día y hora (desde PostgreSQL)
  const horas = page.locator('section[aria-label^="Horas del"] button:not([disabled])');
  await expect(horas.first()).toBeVisible();
  await sinDesborde(page);
  await horas.first().click();
  await page.getByRole("button", { name: "Revisar mi cita" }).click();

  // Paso 4: resumen y confirmación (doble clic no duplica)
  await expect(page.getByText("S/ 35.00").first()).toBeVisible();
  await sinDesborde(page);
  const agendar = page.getByRole("button", { name: "Agendar mi cita" });
  await agendar.dblclick();
  await expect(page.getByTestId("exito-titulo")).toContainText(`¡Listo, ${cliente.nombre}!`);
  await expect(page.getByText("Tu cita quedó agendada")).toBeVisible();
  await sinDesborde(page);

  // Volver al chat y confirmar
  await page.getByRole("link", { name: "Volver a WhatsApp" }).click();
  await expect(page).toHaveURL(/\/demo\/chat/);
  await page.getByRole("combobox").selectOption(cliente.numero);
  const confirmar = page.getByRole("button", { name: "Confirmado" }).last();
  await expect(confirmar).toBeVisible({ timeout: 20_000 });
  await expect(page.getByText(`¡Listo, ${cliente.nombre}! Tu cita quedó agendada`).last()).toBeVisible(); // saluda por el primer nombre
  await confirmar.click();
  const tarjeta = page.getByTestId("tarjeta").last();
  await expect(tarjeta).toBeVisible({ timeout: 20_000 });
  const img = tarjeta.locator("img");
  await expect(img).toBeVisible();
  await expect.poll(() => img.evaluate((i: HTMLImageElement) => i.naturalWidth)).toBe(1080);
  // Solo una tarjeta para esa confirmación
  await expect(page.getByTestId("tarjeta")).toHaveCount(1);
});
