import { NextRequest } from "next/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

// Simula un despliegue sin variables privadas: el sitio debe mostrar «en configuración», no un error.
const guardadas = { DATABASE_URL: process.env.DATABASE_URL, SESSION_SECRET: process.env.SESSION_SECRET, APP_URL: process.env.APP_URL };
beforeAll(() => {
  delete process.env.DATABASE_URL;
  delete process.env.SESSION_SECRET;
  delete process.env.APP_URL;
});
afterAll(() => Object.assign(process.env, guardadas));

const { proxy } = await import("@/proxy");
const { variablesFaltantes } = await import("@/lib/env");

describe("configuración pendiente", () => {
  it("informa solo los nombres de las variables que faltan", () => {
    expect(variablesFaltantes()).toEqual(["APP_URL", "DATABASE_URL", "SESSION_SECRET"]);
  });

  it("las páginas muestran «en configuración» con 503, sin redirigir", async () => {
    const errores = vi.spyOn(console, "error").mockImplementation(() => {});
    for (const ruta of ["/", "/reservar", "/admin/agenda", "/demo/chat"]) {
      const r = await proxy(new NextRequest(`http://localhost:3000${ruta}`));
      expect(r.status, ruta).toBe(503);
      expect(new URL(r.headers.get("x-middleware-rewrite")!).pathname, ruta).toBe("/configuracion");
    }
    // El registro nombra las variables una sola vez y nunca incluye valores.
    expect(errores).toHaveBeenCalledTimes(1);
    expect(String(errores.mock.calls[0]![0])).toContain("APP_URL, DATABASE_URL, SESSION_SECRET".replaceAll(", ", ","));
    errores.mockRestore();
  });

  it("las API responden 503 en JSON", async () => {
    const r = await proxy(new NextRequest("http://localhost:3000/api/reserva/catalogo"));
    expect(r.status).toBe(503);
    expect(await r.json()).toMatchObject({ error: { codigo: "configuracion_pendiente" } });
  });

  it("con la configuración completa, /configuracion vuelve al inicio", async () => {
    Object.assign(process.env, guardadas);
    expect(variablesFaltantes()).toEqual([]);
    const r = await proxy(new NextRequest("http://localhost:3000/configuracion"));
    expect(r.status).toBe(307);
    expect(new URL(r.headers.get("location")!).pathname).toBe("/");
    const inicio = await proxy(new NextRequest("http://localhost:3000/"));
    expect(inicio.headers.get("x-middleware-rewrite")).toBeNull();
  });
});
