"use client";
import { AlertTriangle, ArrowLeft, Loader2, RefreshCw } from "lucide-react";
import { Logo } from "@/components/marca/Logo";

export function Cargando({ texto = "Cargando…" }: { texto?: string }) {
  return (
    <div role="status" aria-live="polite" className="flex items-center justify-center gap-3 py-16 text-noche/70">
      <Loader2 className="animate-spin text-naranja" aria-hidden /> {texto}
    </div>
  );
}

export function Aviso({ tono = "error", children, accion }: { tono?: "error" | "info" | "ok"; children: React.ReactNode; accion?: React.ReactNode }) {
  const estilos = {
    error: "bg-red-50 text-red-900 ring-red-200",
    info: "bg-amber-50 text-amber-950 ring-amber-200",
    ok: "bg-emerald-50 text-emerald-950 ring-emerald-200",
  }[tono];
  return (
    <div role={tono === "error" ? "alert" : "status"} className={`flex flex-col gap-3 rounded-xl p-4 text-sm ring-1 ${estilos}`}>
      <div className="flex gap-2">
        {tono !== "ok" && <AlertTriangle size={18} className="mt-0.5 shrink-0" aria-hidden />}
        <div>{children}</div>
      </div>
      {accion}
    </div>
  );
}

export function BotonReintentar({ onClick, texto = "Reintentar" }: { onClick: () => void; texto?: string }) {
  return (
    <button type="button" onClick={onClick} className="inline-flex min-h-11 items-center gap-2 self-start rounded-lg bg-noche px-4 font-semibold text-marfil">
      <RefreshCw size={16} aria-hidden /> {texto}
    </button>
  );
}

export function BotonPrincipal({
  children,
  onClick,
  disabled,
  cargando,
  type = "button",
}: {
  children: React.ReactNode;
  onClick?: () => void;
  disabled?: boolean;
  cargando?: boolean;
  type?: "button" | "submit";
}) {
  return (
    <button
      type={type}
      onClick={onClick}
      disabled={disabled || cargando}
      aria-busy={cargando || undefined}
      className="flex min-h-14 w-full items-center justify-center gap-2 rounded-2xl bg-naranja px-5 text-lg font-bold text-noche shadow-lg shadow-naranja/25 transition hover:brightness-105 active:scale-[0.99] disabled:cursor-not-allowed disabled:bg-noche/15 disabled:text-noche/50 disabled:shadow-none"
    >
      {cargando && <Loader2 className="animate-spin" size={20} aria-hidden />}
      {children}
    </button>
  );
}

export function Encabezado({
  paso,
  total = 4,
  titulo,
  onAtras,
}: {
  paso: number | null;
  total?: number;
  titulo: string;
  onAtras?: () => void;
}) {
  return (
    <header className="sticky top-0 z-30 border-b border-noche/5 bg-marfil/95 backdrop-blur">
      <div className="mx-auto flex max-w-6xl items-center gap-3 px-4 py-3">
        {onAtras ? (
          <button type="button" onClick={onAtras} className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-white shadow-sm ring-1 ring-noche/10" aria-label="Volver al paso anterior">
            <ArrowLeft size={20} aria-hidden />
          </button>
        ) : (
          <span className="grid h-11 w-11 shrink-0 place-items-center"><Logo compacto /></span>
        )}
        <div className="min-w-0 flex-1">
          {paso !== null && <p className="text-xs font-bold uppercase tracking-wider text-naranja">Paso {paso} de {total}</p>}
          <h1 className="titular truncate text-3xl">{titulo}</h1>
        </div>
        <span className="hidden sm:block"><Logo /></span>
      </div>
      {paso !== null && (
        <div className="mx-auto flex max-w-6xl gap-1.5 px-4 pb-3" role="progressbar" aria-valuemin={1} aria-valuemax={total} aria-valuenow={paso} aria-label={`Paso ${paso} de ${total}`}>
          {Array.from({ length: total }, (_, i) => (
            <span key={i} className={`h-1.5 flex-1 rounded-full transition-colors ${i < paso ? "bg-naranja" : "bg-noche/10"}`} />
          ))}
        </div>
      )}
    </header>
  );
}

/** Barra inferior fija en celular (respeta el área segura). En escritorio se oculta. */
export function BarraInferior({ children, aviso }: { children: React.ReactNode; aviso?: React.ReactNode }) {
  return (
    <div className="pb-seguro fixed inset-x-0 bottom-0 z-30 border-t border-noche/10 bg-marfil/95 px-4 pt-3 backdrop-blur lg:hidden">
      <div className="mx-auto flex max-w-xl flex-col gap-2">
        {aviso}
        {children}
      </div>
    </div>
  );
}
