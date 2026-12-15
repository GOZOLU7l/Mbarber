import "server-only";
import { estadoWhatsApp, numeroNegocio } from "@/lib/env";
import { enlaceWhatsApp } from "@/lib/formato";
import { aResumen, obtenerCita } from "@/lib/server/citas";
import { leerSesion } from "@/lib/server/sesion";
import { estadoMensajeriaCita } from "@/lib/whatsapp/cola";
import type { EstadoSesion } from "@/lib/tipos";

/** Adónde vuelve la persona: el chat real (wa.me) o el simulador en desarrollo. */
export function urlVolverWhatsApp(): string | null {
  if (estadoWhatsApp().modo === "simulator") return "/demo/chat";
  const n = numeroNegocio();
  return n ? enlaceWhatsApp(n, "Agendar cita") : null;
}

export async function estadoSesionActual(): Promise<EstadoSesion> {
  const volverUrl = urlVolverWhatsApp();
  const s = await leerSesion();
  if (!s) return { valida: false, alcance: null, motivo: "sin_sesion", volverUrl };
  const base = { alcance: s.alcance, cliente: { nombre: s.clienteNombre }, volverUrl, venceEn: s.enlaceVence.toISOString() };
  const cita = s.citaId ? await obtenerCita(s.citaId) : null;
  if (cita && cita.clienteId !== s.clienteId) return { valida: false, alcance: null, motivo: "sin_sesion", volverUrl };

  if (s.alcance === "reserva") {
    if (cita) return { ...base, valida: true, cita: aResumen(cita), mensajeria: await estadoMensajeriaCita(cita.id) };
    if (s.enlaceUsado) return { ...base, valida: false, motivo: "usada" };
    if (s.enlaceVence <= new Date()) return { ...base, valida: false, motivo: "vencida" };
    return { ...base, valida: true, cita: null };
  }
  if (!cita) return { ...base, valida: false, motivo: "vencida" };
  const usada = !!s.enlaceUsado;
  const vencida = s.enlaceVence <= new Date();
  return {
    ...base,
    valida: !usada && !vencida,
    motivo: usada ? "usada" : vencida ? "vencida" : undefined,
    cita: aResumen(cita),
    mensajeria: await estadoMensajeriaCita(cita.id),
  };
}
