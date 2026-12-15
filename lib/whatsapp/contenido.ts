import "server-only";
import { MARCA } from "@/lib/config/marca";
import { capitalizar, fechaLarga, formatoSoles, primerNombre, rangoHoras } from "@/lib/formato";
import { firmaCorta, iguales } from "@/lib/server/cripto";
import type { CitaDetalle } from "@/lib/server/citas";
import type { MensajeSaliente } from "@/lib/whatsapp/tipos";

// ─── Referencias validables en botones ──────────────────────────────────────
export function refConfirmar(citaId: string, version: number): string {
  return `conf:${citaId}:${version}:${firmaCorta(`conf:${citaId}:${version}`)}`;
}
export function refGestion(citaId: string): string {
  return `gest:${citaId}:${firmaCorta(`gest:${citaId}`)}`;
}

export type Referencia =
  | { tipo: "confirmar"; citaId: string; version: number }
  | { tipo: "gestion"; citaId: string }
  | { tipo: "menu"; opcion: "agendar" | "ubicaciones" | "ayuda" }
  | { tipo: "invalida" };

export function leerReferencia(id: string): Referencia {
  if (id === "menu:agendar" || id === "menu:ubicaciones" || id === "menu:ayuda") {
    return { tipo: "menu", opcion: id.slice(5) as "agendar" | "ubicaciones" | "ayuda" };
  }
  const conf = /^conf:(\d{1,18}):(\d{1,9}):([0-9a-f]{16})$/.exec(id);
  if (conf) {
    const [, citaId, version, firma] = conf;
    if (iguales(firma!, firmaCorta(`conf:${citaId}:${version}`))) return { tipo: "confirmar", citaId: citaId!, version: Number(version) };
    return { tipo: "invalida" };
  }
  const gest = /^gest:(\d{1,18}):([0-9a-f]{16})$/.exec(id);
  if (gest) {
    const [, citaId, firma] = gest;
    if (iguales(firma!, firmaCorta(`gest:${citaId}`))) return { tipo: "gestion", citaId: citaId! };
  }
  return { tipo: "invalida" };
}

// ─── Textos ─────────────────────────────────────────────────────────────────
export function lineasCita(c: CitaDetalle): string {
  return [
    `📅 ${capitalizar(fechaLarga(c.inicio, c.sede.zona))}`,
    `🕒 ${rangoHoras(c.inicio, c.fin, c.sede.zona)}`,
    `💈 ${c.barbero.nombre} · ${c.servicio.nombre}`,
    `📍 ${c.sede.nombre} — ${c.sede.direccion}`,
    `💵 ${formatoSoles(c.precio)} (pago en el local)`,
  ].join("\n");
}

export function mensajeMenu(nombre: string): MensajeSaliente {
  return {
    tipo: "botones",
    texto: `¡Hola, ${nombre}! 👋 Soy el asistente de ${MARCA.nombre}. ¿En qué te ayudo?`,
    botones: [
      { id: "menu:agendar", titulo: "Agendar cita" },
      { id: "menu:ubicaciones", titulo: "Ver ubicaciones" },
      { id: "menu:ayuda", titulo: "Necesito ayuda" },
    ],
  };
}

export function mensajePedirNombre(reintento: boolean): MensajeSaliente {
  return {
    tipo: "texto",
    texto: reintento
      ? "No pude leer tu nombre. Escribe solo tu nombre, por ejemplo: Andrés."
      : `¡Hola! Bienvenido a ${MARCA.nombre}. Antes de continuar, ¿cómo te llamas? Escribe tu nombre.`,
  };
}

export function mensajeEnlaceReserva(url: string, minutos: number): MensajeSaliente {
  return {
    tipo: "enlace",
    texto: `Toca el botón para elegir barbero, servicio y hora. El enlace es personal y vence en ${minutos} minutos.`,
    boton: "Agendar mi cita",
    url,
  };
}

export function mensajeEnlaceGestion(url: string, minutos: number, c: CitaDetalle): MensajeSaliente {
  return {
    tipo: "enlace",
    texto: `Tu cita:\n${lineasCita(c)}\n\nToca el botón para cambiar la hora o cancelarla. El enlace vence en ${minutos} minutos.`,
    boton: "Gestionar mi cita",
    url,
  };
}

export function mensajeSolicitud(c: CitaDetalle, cambio: boolean): MensajeSaliente {
  const titulo = cambio
    ? `${primerNombre(c.cliente.nombre)}, tu cita cambió. Estos son los nuevos datos:`
    : `¡Listo, ${primerNombre(c.cliente.nombre)}! Tu cita quedó agendada:`;
  return {
    tipo: "botones",
    texto: `${titulo}\n\n${lineasCita(c)}\n\nToca «Confirmado» para confirmar tu asistencia.`,
    botones: [
      { id: refConfirmar(c.id, c.version), titulo: "Confirmado" },
      { id: refGestion(c.id), titulo: "Cambiar o cancelar" },
    ],
  };
}

export function plantillaSolicitud(c: CitaDetalle, cambio: boolean): MensajeSaliente {
  return {
    tipo: "plantilla",
    nombre: cambio ? "davila_cambio_cita" : "davila_confirmar_cita",
    idioma: "es",
    parametros: [
      primerNombre(c.cliente.nombre),
      `${capitalizar(fechaLarga(c.inicio, c.sede.zona))}, ${rangoHoras(c.inicio, c.fin, c.sede.zona)}`,
      `${c.barbero.nombre} · ${c.servicio.nombre}`,
      `${c.sede.nombre} — ${c.sede.direccion}`,
    ],
    payloadBoton: refConfirmar(c.id, c.version),
  };
}

export function mensajeCancelacion(c: CitaDetalle): MensajeSaliente {
  return {
    tipo: "texto",
    texto: `${primerNombre(c.cliente.nombre)}, tu cita del ${fechaLarga(c.inicio, c.sede.zona)} a las ${rangoHoras(c.inicio, c.fin, c.sede.zona)} fue cancelada y el horario quedó libre.\n\nSi quieres otra, escribe «Agendar cita».`,
  };
}

export function plantillaCancelacion(c: CitaDetalle): MensajeSaliente {
  return {
    tipo: "plantilla",
    nombre: "davila_cancelacion_cita",
    idioma: "es",
    parametros: [primerNombre(c.cliente.nombre), `${fechaLarga(c.inicio, c.sede.zona)}, ${rangoHoras(c.inicio, c.fin, c.sede.zona)}`],
  };
}

export function textoComprobante(c: CitaDetalle): string {
  return `✅ Asistencia confirmada, ${primerNombre(c.cliente.nombre)}. ¡Te esperamos!\n\n${lineasCita(c)}`;
}

export function mensajeUbicaciones(sedes: { nombre: string; direccion: string; mapaUrl: string | null; telefono: string | null }[]): MensajeSaliente {
  if (sedes.length === 0) {
    return { tipo: "texto", texto: "Aún no tenemos sedes configuradas. Un miembro del equipo te escribirá pronto." };
  }
  const lineas = sedes.map(
    (s) => `📍 *${s.nombre}*\n${s.direccion}${s.mapaUrl ? `\n${s.mapaUrl}` : ""}${s.telefono ? `\n📞 ${s.telefono}` : ""}`,
  );
  return { tipo: "texto", texto: `Nuestras ubicaciones:\n\n${lineas.join("\n\n")}\n\nEscribe «Agendar cita» cuando quieras reservar.` };
}

export function mensajeAyuda(telefonos: string[]): MensajeSaliente {
  const contacto = telefonos.length
    ? `También puedes llamarnos: ${telefonos.join(" · ")}.`
    : "Te responderemos por este mismo chat.";
  return {
    tipo: "texto",
    texto: `Avisé al equipo de ${MARCA.nombre}. Una persona te responderá por este chat en horario de atención. ${contacto}`,
  };
}

export function mensajeElegirCita(citas: CitaDetalle[]): MensajeSaliente {
  return {
    tipo: "lista",
    texto: "Tienes varias citas próximas. ¿Cuál quieres cambiar o cancelar?",
    boton: "Ver mis citas",
    filas: citas.map((c) => ({
      id: refGestion(c.id),
      titulo: `${capitalizar(fechaLarga(c.inicio, c.sede.zona)).slice(0, 24)}`,
      descripcion: `${rangoHoras(c.inicio, c.fin, c.sede.zona)} · ${c.barbero.nombre} · ${c.servicio.nombre}`,
    })),
  };
}

export function texto(t: string): MensajeSaliente {
  return { tipo: "texto", texto: t };
}

