import { env } from "@/lib/env";
import { iguales } from "@/lib/server/cripto";
import { json } from "@/lib/server/http";
import { procesarCola } from "@/lib/whatsapp/cola";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** Respaldo programado de la cola (Vercel Cron envía Authorization: Bearer CRON_SECRET). */
export async function GET(req: Request) {
  const secreto = env().CRON_SECRET;
  const auth = req.headers.get("authorization") ?? "";
  if (!secreto || !iguales(auth, `Bearer ${secreto}`)) return new Response("No autorizado", { status: 401 });
  const resumen = await procesarCola({ presupuestoMs: 45000, limite: 50 });
  return json(resumen);
}
