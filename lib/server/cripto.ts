import "server-only";
import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { env } from "@/lib/env";

export function sha256Hex(valor: string | Buffer): string {
  return createHash("sha256").update(valor).digest("hex");
}

/** Token de 32 bytes aleatorios en base64url (43 caracteres). */
export function tokenAleatorio(): string {
  return randomBytes(32).toString("base64url");
}

export function esTokenValido(token: unknown): token is string {
  return typeof token === "string" && /^[A-Za-z0-9_-]{43}$/.test(token);
}

export function hmacHex(valor: string, contexto: string): string {
  return createHmac("sha256", env().SESSION_SECRET).update(`${contexto}:${valor}`).digest("hex");
}

export function iguales(a: string, b: string): boolean {
  const ba = Buffer.from(a);
  const bb = Buffer.from(b);
  return ba.length === bb.length && timingSafeEqual(ba, bb);
}

/** Firma corta (16 hex) para referencias en botones de WhatsApp. */
export function firmaCorta(valor: string): string {
  return hmacHex(valor, "boton").slice(0, 16);
}
