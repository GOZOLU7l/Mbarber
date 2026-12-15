import { simuladorHabilitado } from "@/lib/env";
import { obtenerCita } from "@/lib/server/citas";
import { renderTarjeta } from "@/lib/whatsapp/tarjeta";
import { esNumeroDemo } from "@/lib/whatsapp/tipos";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Tarjeta del simulador. Solo en modo simulador y solo para citas de números de demostración. */
export async function GET(req: Request, ctx: { params: Promise<{ citaId: string }> }) {
  if (!simuladorHabilitado()) return new Response("No encontrado", { status: 404 });
  const { citaId } = await ctx.params;
  const numero = new URL(req.url).searchParams.get("numero") ?? "";
  if (!/^\d{1,18}$/.test(citaId)) return new Response("No encontrado", { status: 404 });
  const cita = await obtenerCita(citaId);
  if (!cita || !cita.whatsapp || cita.whatsapp !== numero || !esNumeroDemo(numero) || cita.estado !== "confirmada") {
    return new Response("No encontrado", { status: 404 });
  }
  const png = await renderTarjeta(cita);
  return new Response(Buffer.from(png), {
    headers: { "Content-Type": "image/png", "Cache-Control": "private, no-store", "X-Robots-Tag": "noindex" },
  });
}
