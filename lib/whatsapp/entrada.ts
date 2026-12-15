import "server-only";
import { z } from "zod";
import { db, type Tx } from "@/lib/server/db";
import { normalizarTelefono } from "@/lib/formato";
import { auditar } from "@/lib/server/auditoria";
import { leerReferencia } from "@/lib/whatsapp/contenido";

// Estructura de las notificaciones de WhatsApp Cloud API (solo los campos que se usan).
const esquemaMensaje = z.object({
  from: z.string(),
  id: z.string().min(1).max(256),
  timestamp: z.string().optional(),
  type: z.string(),
  text: z.object({ body: z.string() }).optional(),
  interactive: z
    .object({
      type: z.string(),
      button_reply: z.object({ id: z.string(), title: z.string().optional() }).optional(),
      list_reply: z.object({ id: z.string(), title: z.string().optional() }).optional(),
    })
    .optional(),
  button: z.object({ payload: z.string().optional(), text: z.string().optional() }).optional(),
});

const esquemaEstado = z.object({
  id: z.string(),
  status: z.string(),
  recipient_id: z.string().optional(),
});

const esquemaNotificacion = z.object({
  object: z.string(),
  entry: z.array(
    z.object({
      changes: z.array(
        z.object({
          field: z.string().optional(),
          value: z.object({
            metadata: z.object({ phone_number_id: z.string() }).optional(),
            contacts: z.array(z.object({ wa_id: z.string().optional(), profile: z.object({ name: z.string().optional() }).optional() })).optional(),
            messages: z.array(z.unknown()).optional(),
            statuses: z.array(z.unknown()).optional(),
          }),
        }),
      ),
    }),
  ),
});

type MensajeEntrante = z.infer<typeof esquemaMensaje>;

export interface ResultadoNotificacion {
  mensajes: number;
  estados: number;
  duplicados: number;
  ignorados: number;
}

/**
 * Procesa un lote de notificaciones (mensajes y estados de entrega).
 * Cada evento se deduplica de forma persistente y se procesa en su propia transacción:
 * si algo falla, la excepción sube y el webhook responde 500 para que Meta reintente.
 */
export async function procesarNotificacion(
  cuerpo: unknown,
  opciones: { phoneNumberId: string },
): Promise<ResultadoNotificacion> {
  const datos = esquemaNotificacion.parse(cuerpo);
  const r: ResultadoNotificacion = { mensajes: 0, estados: 0, duplicados: 0, ignorados: 0 };
  if (datos.object !== "whatsapp_business_account") return r;
  for (const entrada of datos.entry) {
    for (const cambio of entrada.changes) {
      const v = cambio.value;
      // Solo se aceptan eventos del número de negocio configurado.
      if (v.metadata?.phone_number_id !== opciones.phoneNumberId) {
        r.ignorados += (v.messages?.length ?? 0) + (v.statuses?.length ?? 0);
        continue;
      }
      const nombres = new Map<string, string>();
      for (const c of v.contacts ?? []) if (c.wa_id && c.profile?.name) nombres.set(c.wa_id, c.profile.name);

      for (const bruto of v.messages ?? []) {
        const m = esquemaMensaje.safeParse(bruto);
        if (!m.success) {
          r.ignorados++;
          continue;
        }
        const nuevo = await procesarMensaje(m.data, nombres.get(m.data.from) ?? null);
        if (nuevo) r.mensajes++;
        else r.duplicados++;
      }
      for (const bruto of v.statuses ?? []) {
        const s = esquemaEstado.safeParse(bruto);
        if (!s.success) {
          r.ignorados++;
          continue;
        }
        if (await procesarEstado(s.data)) r.estados++;
        else r.duplicados++;
      }
    }
  }
  return r;
}

async function procesarEstado(s: z.infer<typeof esquemaEstado>): Promise<boolean> {
  const destino =
    s.status === "sent" ? "enviado" : s.status === "delivered" || s.status === "read" ? "recibido" : s.status === "failed" ? "fallido" : null;
  return db().begin(async (tx) => {
    const ins = await tx`
      INSERT INTO barberia.eventos_whatsapp (id_evento, tipo, resultado)
      VALUES (${`${s.id}:${s.status}`}, 'estado', ${destino}) ON CONFLICT DO NOTHING RETURNING 1`;
    if (ins.count === 0) return false;
    if (!destino) return true;
    // No retroceder: «recibido» no vuelve a «enviado».
    for (const tabla of ["mensajes_whatsapp", "mensajes_salida"] as const) {
      await tx.unsafe(
        `UPDATE barberia.${tabla}
         SET estado = $2, incierto = false, actualizado_en = now(),
             ultimo_error = CASE WHEN $2 = 'fallido' THEN 'Meta informó un fallo de entrega' ELSE ultimo_error END
         WHERE id_externo = $1 AND estado <> 'recibido' AND NOT ($2 = 'enviado' AND estado = 'enviado')`,
        [s.id, destino],
      );
    }
    return true;
  });
}

const PALABRAS_GESTION = /\b(cancelar|cancela|anular|cambiar|cambia|mover|reprogramar)\b/i;

export function nombreValido(texto: string | null): string | null {
  if (!texto) return null;
  const limpio = texto.replace(/\s+/g, " ").trim();
  if (limpio.length < 2 || limpio.length > 60) return null;
  if (!/^[\p{L}][\p{L}\p{M}' .-]*$/u.test(limpio)) return null;
  return limpio
    .split(" ")
    .map((p) => p.charAt(0).toUpperCase() + p.slice(1))
    .join(" ");
}

async function encolar(tx: Tx, destino: string, clienteId: string | null, tipo: string, datos: Record<string, unknown> = {}) {
  await tx`
    INSERT INTO barberia.mensajes_salida (destino, cliente_id, tipo, datos)
    VALUES (${destino}, ${clienteId}, ${tipo}, ${tx.json(datos as never)})`;
}

/** Devuelve false si el evento ya se había procesado. */
async function procesarMensaje(m: MensajeEntrante, nombrePerfil: string | null): Promise<boolean> {
  const remitente = normalizarTelefono(m.from);
  if (!remitente) return true;
  return db().begin(async (tx) => {
    const ins = await tx`
      INSERT INTO barberia.eventos_whatsapp (id_evento, tipo) VALUES (${m.id}, 'mensaje')
      ON CONFLICT DO NOTHING RETURNING 1`;
    if (ins.count === 0) return false;

    const [conv] = await tx<{ estado: string }[]>`
      INSERT INTO barberia.conversaciones (whatsapp) VALUES (${remitente})
      ON CONFLICT (whatsapp) DO UPDATE SET ultimo_entrante_en = now()
      RETURNING estado`;
    const textoPlano = m.type === "text" ? (m.text?.body ?? "").trim() : "";
    const ref =
      m.interactive?.button_reply?.id ?? m.interactive?.list_reply?.id ?? (m.type === "button" ? m.button?.payload : undefined) ?? null;

    // 1) Identificar al cliente por el remitente verificado. Si falta el nombre, pedirlo.
    let [cliente] = await tx<{ id: string; nombre: string }[]>`
      SELECT id::text, nombre FROM barberia.clientes WHERE whatsapp = ${remitente}`;
    if (!cliente) {
      const desdeTexto = conv!.estado === "esperando_nombre" ? nombreValido(textoPlano) : null;
      const nombre = desdeTexto ?? (conv!.estado === "esperando_nombre" ? null : nombreValido(nombrePerfil));
      if (!nombre) {
        await tx`UPDATE barberia.conversaciones SET estado = 'esperando_nombre' WHERE whatsapp = ${remitente}`;
        await encolar(tx, remitente, null, "pedir_nombre", { reintento: conv!.estado === "esperando_nombre" });
        await marcar(tx, m.id, "pedir_nombre");
        return true;
      }
      [cliente] = await tx<{ id: string; nombre: string }[]>`
        INSERT INTO barberia.clientes (nombre, whatsapp, origen) VALUES (${nombre}, ${remitente}, 'whatsapp')
        RETURNING id::text, nombre`;
      await tx`UPDATE barberia.conversaciones SET estado = 'inicio' WHERE whatsapp = ${remitente}`;
      if (desdeTexto) {
        await encolar(tx, remitente, cliente!.id, "menu");
        await marcar(tx, m.id, "cliente_creado");
        return true;
      }
    }
    const clienteId = cliente!.id;

    // 2) Botones y respuestas de lista.
    if (ref) {
      const r = leerReferencia(ref);
      if (r.tipo === "menu") {
        if (r.opcion === "agendar") await encolar(tx, remitente, clienteId, "enlace_reserva");
        if (r.opcion === "ubicaciones") await encolar(tx, remitente, clienteId, "ubicaciones");
        if (r.opcion === "ayuda") {
          await tx`UPDATE barberia.conversaciones SET ayuda_solicitada_en = now(), ayuda_atendida_en = NULL WHERE whatsapp = ${remitente}`;
          await encolar(tx, remitente, clienteId, "ayuda");
        }
        await marcar(tx, m.id, `menu:${r.opcion}`);
        return true;
      }
      if (r.tipo === "confirmar") {
        const resultado = await confirmarDesdeBoton(tx, { ...r, remitente, eventoId: m.id });
        if (resultado !== "confirmada") {
          const textos: Record<string, string> = {
            version: "Este botón es de una versión anterior de tu cita. Usa el mensaje más reciente.",
            ya_confirmada: "Tu cita ya estaba confirmada ✅. ¡Te esperamos!",
            ajena: "No encontramos esa cita en tu número.",
            no_vigente: "Esa cita ya no está vigente. Escribe «Agendar cita» si quieres una nueva.",
          };
          await encolar(tx, remitente, clienteId, "texto", { texto: textos[resultado] ?? textos.no_vigente });
        }
        await marcar(tx, m.id, `confirmar:${resultado}`);
        return true;
      }
      if (r.tipo === "gestion") {
        const [propia] = await tx`
          SELECT 1 FROM barberia.citas WHERE id = ${r.citaId}::bigint AND cliente_id = ${clienteId}::bigint`;
        if (propia) await encolar(tx, remitente, clienteId, "enlace_gestion", { citaId: r.citaId });
        else await encolar(tx, remitente, clienteId, "texto", { texto: "No encontramos esa cita en tu número." });
        await marcar(tx, m.id, propia ? "gestion" : "gestion_ajena");
        return true;
      }
      await encolar(tx, remitente, clienteId, "menu");
      await marcar(tx, m.id, "referencia_invalida");
      return true;
    }

    // 3) Texto libre: pedir cambio/cancelación o mostrar el menú.
    if (textoPlano && PALABRAS_GESTION.test(textoPlano)) {
      const proximas = await tx<{ id: string }[]>`
        SELECT id::text FROM barberia.citas
        WHERE cliente_id = ${clienteId}::bigint AND estado IN ('agendada','confirmada') AND inicio > now()
        ORDER BY inicio LIMIT 10`;
      if (proximas.length === 0) {
        await encolar(tx, remitente, clienteId, "texto", { texto: "No tienes citas próximas para cambiar o cancelar." });
        await encolar(tx, remitente, clienteId, "menu");
      } else if (proximas.length === 1) {
        await encolar(tx, remitente, clienteId, "enlace_gestion", { citaId: proximas[0]!.id });
      } else {
        await encolar(tx, remitente, clienteId, "elegir_cita", { citaIds: proximas.map((p) => p.id) });
      }
      await marcar(tx, m.id, "gestion_texto");
      return true;
    }
    await encolar(tx, remitente, clienteId, "menu");
    await marcar(tx, m.id, "menu");
    return true;
  });
}

async function marcar(tx: Tx, idEvento: string, resultado: string) {
  await tx`UPDATE barberia.eventos_whatsapp SET resultado = ${resultado} WHERE id_evento = ${idEvento}`;
}

/**
 * Confirma la asistencia: verifica remitente, cita y versión vigente antes de llamar a
 * barberia.confirmar. Un evento repetido no genera otro comprobante.
 */
export async function confirmarDesdeBoton(
  tx: Tx,
  d: { citaId: string; version: number; remitente: string; eventoId: string },
): Promise<"confirmada" | "version" | "ya_confirmada" | "ajena" | "no_vigente"> {
  const [c] = await tx<{ version: number; estado: string; whatsapp: string | null; futura: boolean }[]>`
    SELECT c.version, c.estado, cl.whatsapp, c.inicio > now() AS futura
    FROM barberia.citas c JOIN barberia.clientes cl ON cl.id = c.cliente_id
    WHERE c.id = ${d.citaId}::bigint FOR UPDATE OF c`;
  if (!c || c.whatsapp !== d.remitente) return "ajena";
  if (c.version !== d.version) return "version";
  if (c.estado === "confirmada") return "ya_confirmada";
  if (c.estado !== "agendada" || !c.futura) return "no_vigente";
  const [r] = await tx<{ ok: boolean }[]>`
    SELECT barberia.confirmar(${d.citaId}::bigint, ${d.remitente}, ${d.eventoId}) AS ok`;
  if (!r?.ok) return "no_vigente";
  await tx`
    UPDATE barberia.mensajes_whatsapp SET version_cita = ${c.version}
    WHERE cita_id = ${d.citaId}::bigint AND tipo IN ('respuesta','comprobante') AND version_cita IS NULL`;
  await auditar({ actor: "cliente", accion: "confirmar", entidad: "cita", entidadId: d.citaId }, tx);
  return "confirmada";
}
