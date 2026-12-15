import { defineConfig, devices } from "@playwright/test";

// Pruebas de extremo a extremo contra `next start` con la base local de .env.local
// (WHATSAPP_MODE=simulator y datos de demostración cargados con npm run db:seed).
const puerto = Number(process.env.E2E_PORT ?? 3000);

export default defineConfig({
  testDir: "tests/e2e",
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 60_000,
  expect: { timeout: 15_000 },
  reporter: [["list"]],
  use: {
    baseURL: `http://localhost:${puerto}`,
    trace: "off",
    locale: "es-PE",
    timezoneId: "America/Lima",
  },
  projects: [
    { name: "movil-390", use: { ...devices["Desktop Chrome"], viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true } },
    { name: "escritorio-1440", use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 900 } } },
  ],
  webServer: {
    command: `npm run build && npx next start -p ${puerto}`,
    url: `http://localhost:${puerto}`,
    reuseExistingServer: !process.env.CI,
    timeout: 300_000,
  },
});
