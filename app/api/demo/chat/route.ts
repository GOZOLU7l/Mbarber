import { randomUUID } from "node:crypto";
import { z } from "zod";
import { simuladorHabilitado } from "@/lib/env";
import { db } from "@/lib/server/db";
import { huellaIp, json, leerJson, respuestaError, verificarOrigen } from "@/lib/server/http";
import { limitar } from "@/lib/server/limites";
import { ErrorApp } from "@/lib/server/errores";
import { procesarNotificacion } from "@/lib/whatsapp/entrada";
import { procesarCola } from "@/lib/whatsapp/cola";
import { esNumeroDemo } from "@/lib/whatsapp/tipos";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 30;

// En el simulador, el «remitente verificado» es uno de estos números de demostración.
const numero = z.string().regex(/^\+5190000000[1-9]$/);

function exigirSimulador() {
  if (!simuladorHabilitado()) throw new ErrorApp("no_encontrado", 404, "No disponible.");
}

async function transcripcion(n: string) {
  return db()<{ id: string; direccion: string; contenido: unknown; creado: Date }[]>`
    SELECT id::text, direccion, contenido, creado_en AS creado
    FROM barberia.simulador_mensajes WHERE whatsapp = ${n} ORDER BY id DESC LIMIT 80`.then((f) => f.reverse());
}

export async function GET(req: Request) {
  try {
    exigirSimulador();
    const n = numero.parse(new URL(req.url).searchParams.get("numero"));
    return json({ mensajes: await transcripcion(n) });
  } catch (e) {
    return respuestaError(e);
  }
}

const entrada = z.object({
  numero,
  nombrePerfil: z.string().trim().max(60).optional(),
  texto: z.string().trim().min(1).max(500).optional(),
  boton: z.object({ id: z.string().max(256), titulo: z.string().max(40) }).optional(),
});

/** Simula un mensaje entrante y lo procesa con la MISMA lógica del webhook real. */
export async function POST(req: Request) {
  try {
    exigirSimulador();
    verificarOrigen(req);
    await limitar(`demo:${huellaIp(req)}`, 120, 600);
    const d = entrada.parse(await leerJson(req));
    if (!d.texto && !d.boton) throw new ErrorApp("datos_invalidos", 422, "Escribe un mensaje.");
    if (!esNumeroDemo(d.numero)) throw new ErrorApp("prohibido", 403, "Solo números de demostración.");
    const idMensaje = `sim-in-${randomUUID()}`;
    const mensaje = d.boton
      ? { from: d.numero.slice(1), id: idMensaje, type: "interactive", interactive: { type: "button_reply", button_reply: { id: d.boton.id, title: d.boton.titulo } } }
      : { from: d.numero.slice(1), id: idMensaje, type: "text", text: { body: d.texto } };
    await db()`
      INSERT INTO barberia.simulador_mensajes (whatsapp, direccion, contenido)
      VALUES (${d.numero}, 'entrante', ${db().json((d.boton ? { tipo: "boton", titulo: d.boton.titulo } : { tipo: "texto", texto: d.texto }) as never)})`;
    await procesarNotificacion(
      {
        object: "whatsapp_business_account",
        entry: [
          {
            changes: [
              {
                field: "messages",
                value: {
                  metadata: { phone_number_id: "simulador" },
                  contacts: d.nombrePerfil ? [{ wa_id: d.numero.slice(1), profile: { name: d.nombrePerfil } }] : [],
                  messages: [mensaje],
                },
              },
            ],
          },
        ],
      },
      { phoneNumberId: "simulador" },
    );
    await procesarCola({ presupuestoMs: 10000, limite: 10 });
    return json({ mensajes: await transcripcion(d.numero) });
  } catch (e) {
    return respuestaError(e);
  }
}

/** Reinicia solo la transcripción del simulador (las citas y clientes de prueba se conservan). */
export async function DELETE(req: Request) {
  try {
    exigirSimulador();
    verificarOrigen(req);
    const n = numero.parse(new URL(req.url).searchParams.get("numero"));
    await db()`DELETE FROM barberia.simulador_mensajes WHERE whatsapp = ${n}`;
    return json({ ok: true });
  } catch (e) {
    return respuestaError(e);
  }
}
