"use client";
import type { Catalogo, CitaResumen, DiaDisponible, EstadoMensajeria, EstadoSesion, Hueco } from "@/lib/tipos";

export class ErrorApi extends Error {
  constructor(
    public estado: number,
    public codigo: string,
    mensaje: string,
    public extra: Record<string, unknown> = {},
  ) {
    super(mensaje);
  }
}

async function pedir<T>(url: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(url, {
      ...init,
      credentials: "same-origin",
      cache: "no-store",
      headers: init?.body ? { "Content-Type": "application/json" } : undefined,
    });
  } catch {
    throw new ErrorApi(0, "red", "Sin conexión. Revisa tu internet e inténtalo de nuevo.");
  }
  const cuerpo = (await res.json().catch(() => ({}))) as { error?: { codigo: string; mensaje: string } & Record<string, unknown> };
  if (!res.ok) {
    const { codigo = "interno", mensaje = "Ocurrió un problema.", ...extra } = cuerpo.error ?? {};
    throw new ErrorApi(res.status, codigo, mensaje, extra);
  }
  return cuerpo as T;
}

export const api = {
  canjear: (token: string) => pedir<{ ok: true; alcance: string }>("/api/sesion", { method: "POST", body: JSON.stringify({ token }) }),
  sesion: () => pedir<EstadoSesion>("/api/sesion"),
  catalogo: () => pedir<Catalogo>("/api/reserva/catalogo"),
  dias: (sede: string, servicio: string, barbero: string) =>
    pedir<{ dias: DiaDisponible[] }>(`/api/reserva/disponibilidad?${new URLSearchParams({ sede, servicio, barbero })}`),
  huecos: (sede: string, servicio: string, barbero: string, fecha: string) =>
    pedir<{ huecos: Hueco[] }>(`/api/reserva/disponibilidad?${new URLSearchParams({ sede, servicio, barbero, fecha })}`),
  reservar: (datos: Record<string, unknown>) =>
    pedir<{ cita: CitaResumen; mensajeria: EstadoMensajeria; repetida: boolean }>("/api/reserva", {
      method: "POST",
      body: JSON.stringify(datos),
    }),
  reenviar: () => pedir<{ mensajeria: EstadoMensajeria }>("/api/reserva/reenviar", { method: "POST", body: "{}" }),
  gestionar: (datos: Record<string, unknown>) =>
    pedir<{ cita: CitaResumen; mensajeria: EstadoMensajeria }>("/api/gestion", { method: "POST", body: JSON.stringify(datos) }),
};

/** Lee el token del fragmento (#t=...) y limpia la URL para que no quede en el historial. */
export function tomarTokenDeUrl(rutaLimpia: string): string | null {
  if (typeof window === "undefined") return null;
  const hash = new URLSearchParams(window.location.hash.slice(1));
  const token = hash.get("t");
  if (window.location.hash) window.history.replaceState(null, "", rutaLimpia);
  return token;
}
