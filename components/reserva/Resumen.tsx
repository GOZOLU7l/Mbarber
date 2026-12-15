"use client";
import { Calendar, Clock, MapPin, Scissors, User, UserRound, Wallet } from "lucide-react";
import { capitalizar, duracionTexto, fechaLarga, formatoSoles, rangoHoras } from "@/lib/formato";

export interface DatosResumen {
  inicio: string | null;
  fin: string | null;
  zona: string;
  cliente: string;
  barbero: string | null;
  servicio: string | null;
  duracion: number | null;
  precio: string | null;
  sede: string;
  direccion: string;
}

function Fila({
  icono: Icono,
  etiqueta,
  valor,
  detalle,
  onCambiar,
}: {
  icono: typeof Calendar;
  etiqueta: string;
  valor: React.ReactNode;
  detalle?: React.ReactNode;
  onCambiar?: () => void;
}) {
  return (
    <div className="flex items-start gap-3 py-3">
      <span className="mt-0.5 grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-noche text-naranja"><Icono size={18} aria-hidden /></span>
      <div className="min-w-0 flex-1">
        <p className="text-xs font-semibold uppercase tracking-wider text-noche/50">{etiqueta}</p>
        <p className="break-words font-bold">{valor}</p>
        {detalle && <p className="text-sm text-noche/70">{detalle}</p>}
      </div>
      {onCambiar && (
        <button type="button" onClick={onCambiar} className="min-h-11 shrink-0 rounded-lg px-2 text-sm font-bold text-naranja underline-offset-4 hover:underline" aria-label={`Cambiar ${etiqueta.toLowerCase()}`}>
          Cambiar
        </button>
      )}
    </div>
  );
}

export function Resumen({
  datos,
  onCambiar,
  compacto = false,
}: {
  datos: DatosResumen;
  onCambiar?: (paso: 1 | 2 | 3) => void;
  compacto?: boolean;
}) {
  const pendiente = <span className="font-normal text-noche/40">Por elegir</span>;
  return (
    <div className={`divide-y divide-noche/10 rounded-2xl bg-white px-4 shadow-sm ring-1 ring-noche/5 ${compacto ? "text-sm" : ""}`}>
      <Fila
        icono={Calendar}
        etiqueta="Fecha y hora"
        valor={datos.inicio ? capitalizar(fechaLarga(datos.inicio, datos.zona, true)) : pendiente}
        detalle={datos.inicio && datos.fin ? rangoHoras(datos.inicio, datos.fin, datos.zona) : undefined}
        onCambiar={onCambiar ? () => onCambiar(3) : undefined}
      />
      {!compacto && <Fila icono={UserRound} etiqueta="Cliente" valor={datos.cliente} />}
      <Fila icono={User} etiqueta="Barbero" valor={datos.barbero ?? pendiente} onCambiar={onCambiar ? () => onCambiar(1) : undefined} />
      <Fila
        icono={Scissors}
        etiqueta="Servicio"
        valor={datos.servicio ?? pendiente}
        detalle={datos.duracion ? <span className="inline-flex items-center gap-1"><Clock size={13} aria-hidden /> {duracionTexto(datos.duracion)}</span> : undefined}
        onCambiar={onCambiar ? () => onCambiar(2) : undefined}
      />
      <Fila icono={MapPin} etiqueta="Sede" valor={datos.sede} detalle={datos.direccion} />
      <Fila
        icono={Wallet}
        etiqueta="Total"
        valor={datos.precio ? <span className="titular text-4xl text-naranja">{formatoSoles(datos.precio)}</span> : pendiente}
        detalle="Pago en el local"
      />
    </div>
  );
}
