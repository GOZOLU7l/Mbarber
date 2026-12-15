import { CheckCircle2, AlertTriangle } from "lucide-react";
import type { EstadoCita } from "@/lib/tipos";

export function Flash({ ok, error }: { ok?: string; error?: string }) {
  if (!ok && !error) return null;
  return (
    <div
      role={error ? "alert" : "status"}
      className={`mb-4 flex items-start gap-2 rounded-xl p-3 text-sm ring-1 ${error ? "bg-red-50 text-red-900 ring-red-200" : "bg-emerald-50 text-emerald-900 ring-emerald-200"}`}
    >
      {error ? <AlertTriangle size={18} aria-hidden /> : <CheckCircle2 size={18} aria-hidden />}
      <span>{error ?? ok}</span>
    </div>
  );
}

const ESTILOS: Record<EstadoCita, string> = {
  agendada: "bg-amber-100 text-amber-900",
  confirmada: "bg-emerald-100 text-emerald-900",
  cancelada: "bg-noche/10 text-noche/60 line-through",
  atendida: "bg-sky-100 text-sky-900",
  no_asistio: "bg-red-100 text-red-900",
};
const TEXTOS: Record<EstadoCita, string> = {
  agendada: "Pendiente de confirmar",
  confirmada: "Confirmada",
  cancelada: "Cancelada",
  atendida: "Atendida",
  no_asistio: "No asistió",
};

export function InsigniaEstado({ estado }: { estado: EstadoCita }) {
  return <span className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-bold ${ESTILOS[estado]}`}>{TEXTOS[estado]}</span>;
}

export const textoEstado = TEXTOS;

export function Titulo({ children, accion }: { children: React.ReactNode; accion?: React.ReactNode }) {
  return (
    <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
      <h1 className="titular text-5xl">{children}</h1>
      {accion}
    </div>
  );
}

export const claseInput =
  "min-h-11 w-full rounded-lg border border-noche/15 bg-white px-3 text-sm focus:border-naranja focus:outline-none";
export const claseBoton =
  "inline-flex min-h-11 items-center justify-center gap-2 rounded-lg bg-noche px-4 text-sm font-bold text-marfil hover:bg-noche-3 disabled:opacity-50";
export const claseBotonNaranja =
  "inline-flex min-h-11 items-center justify-center gap-2 rounded-lg bg-naranja px-4 text-sm font-bold text-noche hover:brightness-105";
export const claseBotonSec =
  "inline-flex min-h-11 items-center justify-center gap-2 rounded-lg px-3 text-sm font-semibold ring-1 ring-noche/15 hover:ring-naranja";

export function Campo({ etiqueta, children, ayuda }: { etiqueta: string; children: React.ReactNode; ayuda?: string }) {
  return (
    <label className="flex flex-col gap-1 text-sm">
      <span className="font-semibold">{etiqueta}</span>
      {children}
      {ayuda && <span className="text-xs text-noche/60">{ayuda}</span>}
    </label>
  );
}

export function Tarjeta({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  return <div className={`rounded-2xl bg-white p-4 shadow-sm ring-1 ring-noche/5 ${className}`}>{children}</div>;
}

/** Lee ?ok= y ?error= de searchParams. */
export function flashDe(sp: Record<string, string | string[] | undefined>) {
  const v = (k: string) => (typeof sp[k] === "string" ? (sp[k] as string) : undefined);
  return { ok: v("ok"), error: v("error") };
}
