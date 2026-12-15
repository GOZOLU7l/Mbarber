import "server-only";
import { NextResponse } from "next/server";
import { ZodError } from "zod";
import { appUrl } from "@/lib/env";
import { aErrorApp, ErrorApp } from "@/lib/server/errores";
import { hmacHex } from "@/lib/server/cripto";

const SIN_CACHE = { "Cache-Control": "private, no-store", "X-Robots-Tag": "noindex" };

/** Convierte bigint a texto en JSON (los ids de PostgreSQL llegan como string en postgres.js). */
export function json(datos: unknown, estado = 200): NextResponse {
  return new NextResponse(
    JSON.stringify(datos, (_k, v) => (typeof v === "bigint" ? v.toString() : v)),
    { status: estado, headers: { "Content-Type": "application/json; charset=utf-8", ...SIN_CACHE } },
  );
}

export function respuestaError(e: unknown): NextResponse {
  if (e instanceof ZodError) {
    return json({ error: { codigo: "datos_invalidos", mensaje: "Revisa los datos enviados." } }, 422);
  }
  const app = e instanceof ErrorApp ? e : aErrorApp(e);
  return json({ error: { codigo: app.codigo, mensaje: app.message, ...app.extra } }, app.estado);
}

/**
 * Protección contra solicitudes de otros orígenes en operaciones con cookies.
 * Acepta solo el origen configurado en APP_URL (o Sec-Fetch-Site same-origin si falta Origin).
 */
export function verificarOrigen(req: Request): void {
  const origen = req.headers.get("origin");
  if (origen) {
    if (origen !== appUrl().origin) throw new ErrorApp("origen_invalido", 403, "Origen no permitido.");
    return;
  }
  if (req.headers.get("sec-fetch-site") !== "same-origin") {
    throw new ErrorApp("origen_invalido", 403, "Origen no permitido.");
  }
}

/** Identificador anónimo de la IP para límites de solicitudes (no se guarda la IP). */
export function huellaIp(req: Request): string {
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || req.headers.get("x-real-ip") || "local";
  return hmacHex(ip, "ip").slice(0, 32);
}

export async function leerJson(req: Request, maxBytes = 16_384): Promise<unknown> {
  const texto = await req.text();
  if (texto.length > maxBytes) throw new ErrorApp("datos_invalidos", 413, "Solicitud demasiado grande.");
  try {
    return JSON.parse(texto);
  } catch {
    throw new ErrorApp("datos_invalidos", 400, "JSON inválido.");
  }
}
