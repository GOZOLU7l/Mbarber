import "server-only";
import { env, estadoWhatsApp } from "@/lib/env";
import { db } from "@/lib/server/db";
import {
  ErrorEnvioIncierto,
  ErrorEnvioPermanente,
  ErrorEnvioTemporal,
  esNumeroDemo,
  type MensajeSaliente,
  type ResultadoEnvio,
  type Transporte,
} from "@/lib/whatsapp/tipos";

const LIMITE_MS = 8000;

/** Devuelve el transporte del modo efectivo, o null si WhatsApp está desactivado. */
export function obtenerTransporte(): Transporte | null {
  const { modo } = estadoWhatsApp();
  if (modo === "simulator") return transporteSimulador;
  if (modo === "cloud") return transporteCloud;
  return null;
}

// ─── Simulador: escribe en la transcripción de /demo/chat ───────────────────
const transporteSimulador: Transporte = {
  modo: "simulator",
  async enviar(destino, mensaje) {
    if (!esNumeroDemo(destino)) {
      throw new ErrorEnvioPermanente("El simulador solo conversa con números de demostración.");
    }
    const contenido =
      mensaje.tipo === "imagen"
        ? { tipo: "imagen", caption: mensaje.caption, citaId: mensaje.ref.citaId }
        : mensaje;
    const [fila] = await db()<{ id: string }[]>`
      INSERT INTO barberia.simulador_mensajes (whatsapp, direccion, contenido)
      VALUES (${destino}, 'saliente', ${db().json(contenido as never)}) RETURNING id`;
    return { idExterno: `sim.${fila!.id}` };
  },
};

// ─── WhatsApp Cloud API (Meta) ───────────────────────────────────────────────
function urlGraph(ruta: string): string {
  const e = env();
  return `https://graph.facebook.com/${e.WHATSAPP_GRAPH_VERSION}/${e.WHATSAPP_PHONE_NUMBER_ID}/${ruta}`;
}

async function llamarGraph(ruta: string, init: RequestInit): Promise<Record<string, unknown>> {
  let res: Response;
  try {
    res = await fetch(urlGraph(ruta), {
      ...init,
      headers: { Authorization: `Bearer ${env().WHATSAPP_ACCESS_TOKEN}`, ...(init.headers ?? {}) },
      signal: AbortSignal.timeout(LIMITE_MS),
      cache: "no-store",
    });
  } catch (e) {
    if (e instanceof Error && (e.name === "TimeoutError" || e.name === "AbortError")) {
      throw new ErrorEnvioIncierto("Meta no respondió a tiempo");
    }
    throw new ErrorEnvioTemporal("No se pudo conectar con Meta");
  }
  const cuerpo = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) {
    const err = (cuerpo.error ?? {}) as { code?: number; message?: string };
    // No se registran tokens ni números: solo código y texto del proveedor.
    const texto = `Meta ${res.status}${err.code ? ` (código ${err.code})` : ""}: ${String(err.message ?? "error").slice(0, 160)}`;
    if (res.status === 429 || res.status >= 500) throw new ErrorEnvioTemporal(texto);
    throw new ErrorEnvioPermanente(texto);
  }
  return cuerpo;
}

function cuerpoMeta(destino: string, mensaje: Exclude<MensajeSaliente, { tipo: "imagen" }>) {
  const base = { messaging_product: "whatsapp", recipient_type: "individual", to: destino.replace(/^\+/, "") };
  switch (mensaje.tipo) {
    case "texto":
      return { ...base, type: "text", text: { body: mensaje.texto, preview_url: false } };
    case "botones":
      return {
        ...base,
        type: "interactive",
        interactive: {
          type: "button",
          body: { text: mensaje.texto },
          action: {
            buttons: mensaje.botones.map((b) => ({ type: "reply", reply: { id: b.id, title: b.titulo.slice(0, 20) } })),
          },
        },
      };
    case "enlace":
      return {
        ...base,
        type: "interactive",
        interactive: {
          type: "cta_url",
          body: { text: mensaje.texto },
          action: { name: "cta_url", parameters: { display_text: mensaje.boton.slice(0, 20), url: mensaje.url } },
        },
      };
    case "lista":
      return {
        ...base,
        type: "interactive",
        interactive: {
          type: "list",
          body: { text: mensaje.texto },
          action: {
            button: mensaje.boton.slice(0, 20),
            sections: [
              {
                title: "Tus citas",
                rows: mensaje.filas.slice(0, 10).map((f) => ({
                  id: f.id,
                  title: f.titulo.slice(0, 24),
                  description: f.descripcion?.slice(0, 72),
                })),
              },
            ],
          },
        },
      };
    case "plantilla":
      return {
        ...base,
        type: "template",
        template: {
          name: mensaje.nombre,
          language: { code: mensaje.idioma },
          components: [
            { type: "body", parameters: mensaje.parametros.map((t) => ({ type: "text", text: t })) },
            ...(mensaje.payloadBoton
              ? [{ type: "button", sub_type: "quick_reply", index: "0", parameters: [{ type: "payload", payload: mensaje.payloadBoton }] }]
              : []),
          ],
        },
      };
  }
}

const transporteCloud: Transporte = {
  modo: "cloud",
  async enviar(destino, mensaje): Promise<ResultadoEnvio> {
    if (esNumeroDemo(destino)) {
      throw new ErrorEnvioPermanente("Número de demostración: no se envían mensajes reales.");
    }
    let cuerpo: Record<string, unknown>;
    if (mensaje.tipo === "imagen") {
      // 1) Subir la tarjeta como medio autorizado de la cuenta. 2) Enviar por su id.
      const form = new FormData();
      form.append("messaging_product", "whatsapp");
      form.append("type", "image/png");
      form.append("file", new Blob([Buffer.from(mensaje.png)], { type: "image/png" }), "cita.png");
      const subida = await llamarGraph("media", { method: "POST", body: form });
      const mediaId = String(subida.id ?? "");
      if (!mediaId) throw new ErrorEnvioTemporal("Meta no devolvió el id del medio");
      cuerpo = {
        messaging_product: "whatsapp",
        recipient_type: "individual",
        to: destino.replace(/^\+/, ""),
        type: "image",
        image: { id: mediaId, caption: mensaje.caption },
      };
    } else {
      cuerpo = cuerpoMeta(destino, mensaje);
    }
    const r = await llamarGraph("messages", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(cuerpo),
    });
    const id = (r.messages as { id?: string }[] | undefined)?.[0]?.id;
    if (!id) throw new ErrorEnvioIncierto("Meta respondió sin id de mensaje");
    return { idExterno: id };
  },
};
