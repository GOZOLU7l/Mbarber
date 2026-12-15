import { after } from "next/server";
import { createHmac } from "node:crypto";
import { env, estadoWhatsApp } from "@/lib/env";
import { iguales } from "@/lib/server/cripto";
import { procesarNotificacion } from "@/lib/whatsapp/entrada";
import { procesarCola } from "@/lib/whatsapp/cola";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 30;

const MAX_CUERPO = 1_000_000;

/** Desafío de verificación de Meta (hub.mode=subscribe). */
export async function GET(req: Request) {
  const e = env();
  const p = new URL(req.url).searchParams;
  const token = p.get("hub.verify_token") ?? "";
  if (
    e.WHATSAPP_MODE === "cloud" &&
    e.WHATSAPP_VERIFY_TOKEN &&
    p.get("hub.mode") === "subscribe" &&
    iguales(token, e.WHATSAPP_VERIFY_TOKEN)
  ) {
    return new Response(p.get("hub.challenge") ?? "", { status: 200, headers: { "Content-Type": "text/plain" } });
  }
  return new Response("Prohibido", { status: 403 });
}

/** Notificaciones: firma X-Hub-Signature-256 sobre el cuerpo ORIGINAL antes de leer el JSON. */
export async function POST(req: Request) {
  const estado = estadoWhatsApp();
  const e = env();
  if (estado.configurado !== "cloud" || !e.WHATSAPP_APP_SECRET || !e.WHATSAPP_PHONE_NUMBER_ID) {
    return new Response("Webhook no configurado", { status: 404 });
  }
  const crudo = Buffer.from(await req.arrayBuffer());
  if (crudo.length > MAX_CUERPO) return new Response("Demasiado grande", { status: 413 });
  const firma = req.headers.get("x-hub-signature-256") ?? "";
  const esperada = `sha256=${createHmac("sha256", e.WHATSAPP_APP_SECRET).update(crudo).digest("hex")}`;
  if (!iguales(firma, esperada)) return new Response("Firma inválida", { status: 401 });

  let cuerpo: unknown;
  try {
    cuerpo = JSON.parse(crudo.toString("utf8"));
  } catch {
    return new Response("JSON inválido", { status: 400 });
  }
  try {
    // Persistir cada evento y su trabajo ANTES de responder 200.
    await procesarNotificacion(cuerpo, { phoneNumberId: e.WHATSAPP_PHONE_NUMBER_ID });
  } catch (err) {
    console.error("[webhook] no se pudo procesar el lote", err instanceof Error ? err.name : "");
    return new Response("Reintentar", { status: 500 }); // Meta reintenta; la deduplicación evita duplicados
  }
  // Intento inmediato y acotado de envío. Si no alcanza, queda en cola persistente.
  if (estado.modo === "cloud") {
    after(async () => {
      await procesarCola({ presupuestoMs: 15000 }).catch(() => undefined);
    });
  }
  return new Response("OK", { status: 200 });
}
