import "server-only";
import { appUrl, env, estadoWhatsApp } from "@/lib/env";
import { db } from "@/lib/server/db";
import { obtenerCita, type CitaDetalle } from "@/lib/server/citas";
import { sha256Hex, tokenAleatorio } from "@/lib/server/cripto";
import { primerNombre } from "@/lib/formato";
import { obtenerTransporte } from "@/lib/whatsapp/transporte";
import { renderTarjeta } from "@/lib/whatsapp/tarjeta";
import {
  mensajeAyuda,
  mensajeCancelacion,
  mensajeElegirCita,
  mensajeEnlaceGestion,
  mensajeEnlaceReserva,
  mensajeMenu,
  mensajePedirNombre,
  mensajeSolicitud,
  mensajeUbicaciones,
  plantillaCancelacion,
  plantillaSolicitud,
  textoComprobante,
} from "@/lib/whatsapp/contenido";
import {
  ErrorEnvioIncierto,
  ErrorEnvioPermanente,
  type MensajeSaliente,
  type Transporte,
} from "@/lib/whatsapp/tipos";
import type { EstadoMensajeria } from "@/lib/tipos";

const MAX_INTENTOS = 5;
const ESPERAS_SEG = [30, 120, 600, 1800, 3600];

class Omitir extends Error {}

interface Trabajo {
  tabla: "mensajes_whatsapp" | "mensajes_salida";
  id: string;
  tipo: string;
  intentos: number;
  citaId: string | null;
  destino: string | null;
  clienteId: string | null;
  datos: Record<string, unknown>;
}

export interface ResumenCola {
  modo: string;
  enviados: number;
  reintentos: number;
  fallidos: number;
  inciertos: number;
}

/**
 * Procesa trabajos pendientes con un presupuesto de tiempo acotado.
 * Los trabajos se reclaman de forma atómica (FOR UPDATE SKIP LOCKED + bloqueo temporal),
 * así dos invocaciones simultáneas nunca envían el mismo mensaje.
 */
export async function procesarCola(
  opciones: { limite?: number; presupuestoMs?: number; citaId?: string; mensajeSalidaId?: string } = {},
): Promise<ResumenCola> {
  const transporte = obtenerTransporte();
  const resumen: ResumenCola = { modo: estadoWhatsApp().modo, enviados: 0, reintentos: 0, fallidos: 0, inciertos: 0 };
  if (!transporte) return resumen;
  const limite = opciones.limite ?? 10;
  const hasta = Date.now() + (opciones.presupuestoMs ?? 8000);
  const trabajos = await reclamar(limite, opciones);
  for (const t of trabajos) {
    if (Date.now() > hasta) {
      await liberar(t);
      continue;
    }
    const r = await ejecutar(transporte, t);
    resumen[r]++;
  }
  return resumen;
}

async function reclamar(
  limite: number,
  o: { citaId?: string; mensajeSalidaId?: string },
): Promise<Trabajo[]> {
  const sql = db();
  const deCita = o.mensajeSalidaId
    ? []
    : await sql<Trabajo[]>`
    UPDATE barberia.mensajes_whatsapp m
    SET bloqueado_hasta = now() + interval '90 seconds', intentos = m.intentos + 1, actualizado_en = now()
    WHERE m.id IN (
      SELECT id FROM barberia.mensajes_whatsapp
      WHERE estado = 'pendiente' AND tipo <> 'respuesta' AND NOT incierto AND proximo_intento <= now()
        AND (bloqueado_hasta IS NULL OR bloqueado_hasta < now())
        AND (${o.citaId ?? null}::bigint IS NULL OR cita_id = ${o.citaId ?? null}::bigint)
      ORDER BY id LIMIT ${limite} FOR UPDATE SKIP LOCKED)
    RETURNING 'mensajes_whatsapp' AS tabla, m.id::text, m.tipo, m.intentos, m.cita_id::text AS "citaId",
              NULL::text AS destino, NULL::text AS "clienteId", '{}'::jsonb AS datos`;
  const sueltos = o.citaId
    ? []
    : await sql<Trabajo[]>`
    UPDATE barberia.mensajes_salida m
    SET bloqueado_hasta = now() + interval '90 seconds', intentos = m.intentos + 1, actualizado_en = now()
    WHERE m.id IN (
      SELECT id FROM barberia.mensajes_salida
      WHERE estado = 'pendiente' AND NOT incierto AND proximo_intento <= now()
        AND (bloqueado_hasta IS NULL OR bloqueado_hasta < now())
        AND (${o.mensajeSalidaId ?? null}::bigint IS NULL OR id = ${o.mensajeSalidaId ?? null}::bigint)
      ORDER BY id LIMIT ${limite} FOR UPDATE SKIP LOCKED)
    RETURNING 'mensajes_salida' AS tabla, m.id::text, m.tipo, m.intentos, NULL::text AS "citaId",
              m.destino, m.cliente_id::text AS "clienteId", m.datos`;
  return [...sueltos, ...deCita].sort((a, b) => Number(a.id) - Number(b.id));
}

async function liberar(t: Trabajo) {
  await db().unsafe(
    `UPDATE barberia.${t.tabla} SET bloqueado_hasta = NULL, intentos = GREATEST(intentos - 1, 0) WHERE id = $1`,
    [t.id],
  );
}

async function ejecutar(transporte: Transporte, t: Trabajo): Promise<keyof Omit<ResumenCola, "modo">> {
  const sql = db();
  try {
    const { destino, mensaje, nota } = await construir(transporte, t);
    const r = await transporte.enviar(destino, mensaje);
    await sql.unsafe(
      `UPDATE barberia.${t.tabla}
       SET estado = 'enviado', id_externo = $2, enviado_en = now(), bloqueado_hasta = NULL,
           ultimo_error = $3, actualizado_en = now()
       WHERE id = $1`,
      [t.id, r.idExterno, nota],
    );
    return "enviados";
  } catch (e) {
    const texto = (e instanceof Error ? e.message : "Error desconocido").slice(0, 300);
    if (e instanceof Omitir) {
      await sql.unsafe(
        `UPDATE barberia.${t.tabla} SET estado = 'fallido', ultimo_error = $2, bloqueado_hasta = NULL, actualizado_en = now() WHERE id = $1`,
        [t.id, `Omitido: ${texto}`],
      );
      return "fallidos";
    }
    if (e instanceof ErrorEnvioIncierto) {
      await sql.unsafe(
        `UPDATE barberia.${t.tabla} SET incierto = true, ultimo_error = $2, bloqueado_hasta = NULL, actualizado_en = now() WHERE id = $1`,
        [t.id, `Resultado incierto: ${texto}. Concilia en el panel antes de reintentar.`],
      );
      return "inciertos";
    }
    if (e instanceof ErrorEnvioPermanente || t.intentos >= MAX_INTENTOS) {
      await sql.unsafe(
        `UPDATE barberia.${t.tabla} SET estado = 'fallido', ultimo_error = $2, bloqueado_hasta = NULL, actualizado_en = now() WHERE id = $1`,
        [t.id, texto],
      );
      return "fallidos";
    }
    const espera = ESPERAS_SEG[Math.min(t.intentos - 1, ESPERAS_SEG.length - 1)] ?? 3600;
    await sql.unsafe(
      `UPDATE barberia.${t.tabla}
       SET proximo_intento = now() + make_interval(secs => $3), ultimo_error = $2, bloqueado_hasta = NULL, actualizado_en = now()
       WHERE id = $1`,
      [t.id, texto, espera],
    );
    return "reintentos";
  }
}

async function fueraDeVentana(whatsapp: string): Promise<boolean> {
  const [c] = await db()<{ fuera: boolean }[]>`
    SELECT ultimo_entrante_en < now() - interval '23 hours 30 minutes' AS fuera
    FROM barberia.conversaciones WHERE whatsapp = ${whatsapp}`;
  return c ? c.fuera : true;
}

async function construir(
  transporte: Transporte,
  t: Trabajo,
): Promise<{ destino: string; mensaje: MensajeSaliente; nota: string | null }> {
  if (t.tabla === "mensajes_whatsapp") {
    const cita = await obtenerCita(t.citaId!);
    if (!cita) throw new Omitir("la cita no existe");
    if (!cita.whatsapp) throw new Omitir("el cliente no tiene WhatsApp verificado");
    return { destino: cita.whatsapp, ...(await construirDeCita(transporte, t, cita)) };
  }
  return { destino: t.destino!, mensaje: await construirSuelto(t), nota: null };
}

async function construirDeCita(
  transporte: Transporte,
  t: Trabajo,
  cita: CitaDetalle,
): Promise<{ mensaje: MensajeSaliente; nota: string | null }> {
  const cloudFuera = transporte.modo === "cloud" && (await fueraDeVentana(cita.whatsapp!));
  switch (t.tipo) {
    case "solicitud":
    case "cambio": {
      if (cita.estado !== "agendada") throw new Omitir(`la cita está ${cita.estado}`);
      const cambio = t.tipo === "cambio";
      return { mensaje: cloudFuera ? plantillaSolicitud(cita, cambio) : mensajeSolicitud(cita, cambio), nota: null };
    }
    case "cancelacion":
      return { mensaje: cloudFuera ? plantillaCancelacion(cita) : mensajeCancelacion(cita), nota: null };
    case "comprobante": {
      if (cita.estado !== "confirmada") throw new Omitir(`la cita está ${cita.estado}`);
      try {
        const png = await renderTarjeta(cita);
        return { mensaje: { tipo: "imagen", png, caption: "✅ Tu cita está confirmada. ¡Te esperamos!", ref: { citaId: cita.id } }, nota: null };
      } catch (e) {
        // Si falla la tarjeta, se envía el resumen en texto y se registra el fallo.
        console.error("[tarjeta] no se pudo generar", e instanceof Error ? e.message : "");
        return { mensaje: { tipo: "texto", texto: textoComprobante(cita) }, nota: "Tarjeta no generada: se envió resumen en texto" };
      }
    }
    default:
      throw new Omitir(`tipo ${t.tipo} no se envía`);
  }
}

async function construirSuelto(t: Trabajo): Promise<MensajeSaliente> {
  const sql = db();
  const nombre = t.clienteId
    ? ((await sql<{ nombre: string }[]>`SELECT nombre FROM barberia.clientes WHERE id = ${t.clienteId}`)[0]?.nombre ?? "")
    : "";
  const ttl = env().RESERVATION_LINK_TTL_MINUTES;
  switch (t.tipo) {
    case "menu":
      return mensajeMenu(primerNombre(nombre));
    case "pedir_nombre":
      return mensajePedirNombre(Boolean(t.datos.reintento));
    case "enlace_reserva": {
      if (!t.clienteId) throw new Omitir("sin cliente");
      // El token se genera al enviar y solo se guarda su SHA-256.
      const token = tokenAleatorio();
      await sql`
        INSERT INTO barberia.enlaces_reserva (cliente_id, token_hash, vence_en)
        VALUES (${t.clienteId}, ${sha256Hex(token)}, now() + make_interval(mins => ${ttl}))`;
      return mensajeEnlaceReserva(`${appUrl().origin}/reservar#t=${token}`, ttl);
    }
    case "enlace_gestion": {
      const citaId = String(t.datos.citaId ?? "");
      const cita = citaId ? await obtenerCita(citaId) : null;
      if (!cita || cita.clienteId !== t.clienteId) throw new Omitir("cita no válida para este cliente");
      if (!["agendada", "confirmada"].includes(cita.estado) || new Date(cita.inicio) <= new Date()) {
        return { tipo: "texto", texto: "Esa cita ya no se puede modificar. Escribe «Agendar cita» si quieres una nueva." };
      }
      const token = tokenAleatorio();
      await sql`
        INSERT INTO barberia.enlaces_reserva (cliente_id, token_hash, vence_en, alcance, cita_id)
        VALUES (${t.clienteId}, ${sha256Hex(token)}, now() + make_interval(mins => ${ttl}), 'gestion', ${citaId})`;
      return mensajeEnlaceGestion(`${appUrl().origin}/gestionar#t=${token}`, ttl, cita);
    }
    case "elegir_cita": {
      const ids = (t.datos.citaIds as string[] | undefined) ?? [];
      const citas = (await Promise.all(ids.slice(0, 10).map((i) => obtenerCita(i)))).filter(
        (c): c is CitaDetalle => !!c && c.clienteId === t.clienteId,
      );
      if (citas.length === 0) throw new Omitir("sin citas");
      return mensajeElegirCita(citas);
    }
    case "ubicaciones": {
      const sedes = await sql<{ nombre: string; direccion: string; mapaUrl: string | null; telefono: string | null }[]>`
        SELECT nombre, direccion, mapa_url AS "mapaUrl", telefono_contacto AS telefono
        FROM barberia.sedes WHERE activa ORDER BY id`;
      return mensajeUbicaciones(sedes);
    }
    case "ayuda": {
      const tel = await sql<{ telefono: string }[]>`
        SELECT DISTINCT telefono_contacto AS telefono FROM barberia.sedes WHERE activa AND telefono_contacto IS NOT NULL`;
      return mensajeAyuda(tel.map((r) => r.telefono));
    }
    case "texto":
      return { tipo: "texto", texto: String(t.datos.texto ?? "").slice(0, 1000) };
    default:
      throw new Omitir(`tipo ${t.tipo} desconocido`);
  }
}

/** Intento inmediato y acotado para los mensajes de una cita (tras reservar o al reintentar). */
export async function enviarMensajesDeCita(citaId: string, presupuestoMs = 7000): Promise<EstadoMensajeria> {
  const { modo } = estadoWhatsApp();
  if (modo === "off") return "desactivado";
  await procesarCola({ citaId, presupuestoMs, limite: 3 });
  return estadoMensajeriaCita(citaId);
}

export async function estadoMensajeriaCita(citaId: string): Promise<EstadoMensajeria> {
  const { modo } = estadoWhatsApp();
  if (modo === "off") return "desactivado";
  const [m] = await db()<{ estado: string; incierto: boolean }[]>`
    SELECT estado, incierto FROM barberia.mensajes_whatsapp
    WHERE cita_id = ${citaId} AND tipo IN ('solicitud','cambio') ORDER BY id DESC LIMIT 1`;
  if (!m) return "pendiente";
  if (m.estado === "enviado" || m.estado === "recibido") return modo === "simulator" ? "simulado" : "enviado";
  if (m.estado === "fallido") return "fallido";
  return "pendiente";
}
