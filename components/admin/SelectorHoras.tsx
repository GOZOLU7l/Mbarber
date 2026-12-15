import { formatoSoles, hora12 } from "@/lib/formato";
import type { Hueco } from "@/lib/tipos";

/** Radios de horas libres (servidor). Las ocupadas se muestran deshabilitadas. */
export function SelectorHoras({ huecos, zona }: { huecos: Hueco[]; zona: string }) {
  if (huecos.length === 0) return <p className="text-sm text-noche/60">No hay horas en este día.</p>;
  return (
    <fieldset>
      <legend className="mb-2 text-sm font-semibold">Hora</legend>
      <div className="grid grid-cols-3 gap-2 sm:grid-cols-5 md:grid-cols-6">
        {huecos.map((h) => (
          <label
            key={h.inicio}
            className={`flex min-h-11 cursor-pointer items-center justify-center rounded-lg text-sm font-bold ring-1 has-[:checked]:bg-naranja has-[:checked]:ring-naranja ${h.libre ? "bg-white ring-noche/15" : "cursor-not-allowed bg-noche/5 text-noche/35 line-through ring-transparent"}`}
          >
            <input
              type="radio"
              name="hueco"
              required
              disabled={!h.libre}
              value={h.libre ? JSON.stringify({ horarioId: h.horarioId, inicio: h.inicio, precio: h.precio }) : ""}
              className="sr-only"
            />
            {hora12(h.inicio, zona)}
          </label>
        ))}
      </div>
      {huecos.find((h) => h.libre)?.precio && <p className="mt-2 text-xs text-noche/60">Tarifa vigente: {formatoSoles(huecos.find((h) => h.libre)!.precio!)}</p>}
    </fieldset>
  );
}
