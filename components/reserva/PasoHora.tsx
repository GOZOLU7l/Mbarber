"use client";
import { ChevronLeft, ChevronRight, Moon, Sun, UserCheck } from "lucide-react";
import { Aviso, BotonReintentar, Cargando } from "@/components/reserva/ui";
import { capitalizar, formatoSoles, hora12, horaDelDia, partesDia } from "@/lib/formato";
import type { DiaDisponible, Hueco } from "@/lib/tipos";

type Carga<T> = { estado: "cargando" } | { estado: "error"; mensaje: string } | { estado: "listo"; datos: T };

export function PasoHora({
  zona,
  dias,
  semana,
  onSemana,
  fecha,
  onFecha,
  huecos,
  hueco,
  onHueco,
  cualquiera,
  onReintentarDias,
  onReintentarHuecos,
  aviso,
}: {
  zona: string;
  dias: Carga<DiaDisponible[]>;
  semana: number;
  onSemana: (s: number) => void;
  fecha: string | null;
  onFecha: (f: string) => void;
  huecos: Carga<Hueco[]> | null;
  hueco: Hueco | null;
  onHueco: (h: Hueco) => void;
  cualquiera: boolean;
  onReintentarDias: () => void;
  onReintentarHuecos: () => void;
  aviso?: React.ReactNode;
}) {
  if (dias.estado === "cargando") return <Cargando texto="Buscando días disponibles…" />;
  if (dias.estado === "error") {
    return <Aviso accion={<BotonReintentar onClick={onReintentarDias} />}>{dias.mensaje}</Aviso>;
  }
  const lista = dias.datos;
  if (!lista.some((d) => d.estado === "disponible")) {
    return (
      <Aviso tono="info">
        No hay horas libres en los próximos días para esta combinación. Prueba con otro barbero o servicio, o escríbenos por WhatsApp.
      </Aviso>
    );
  }
  const semanas = Math.max(1, Math.ceil(lista.length / 7));
  const visibles = lista.slice(semana * 7, semana * 7 + 7);
  const diaActual = lista.find((d) => d.fecha === fecha);
  const siguiente = lista.find((d) => d.estado === "disponible" && fecha !== null && d.fecha > fecha);
  const primera = visibles[0] ? partesDia(visibles[0].fecha) : null;

  return (
    <div className="flex flex-col gap-5">
      {aviso}
      <section aria-label="Elegir día">
        <div className="mb-2 flex items-center justify-between">
          <p className="font-bold capitalize">{primera ? `${primera.mes} · semana ${semana + 1} de ${semanas}` : ""}</p>
          <div className="flex gap-2">
            <button
              type="button"
              disabled={semana === 0}
              onClick={() => onSemana(semana - 1)}
              className="grid h-11 w-11 place-items-center rounded-full bg-white ring-1 ring-noche/10 disabled:opacity-40"
              aria-label="Semana anterior"
            >
              <ChevronLeft aria-hidden />
            </button>
            <button
              type="button"
              disabled={semana >= semanas - 1}
              onClick={() => onSemana(semana + 1)}
              className="grid h-11 w-11 place-items-center rounded-full bg-white ring-1 ring-noche/10 disabled:opacity-40"
              aria-label="Semana siguiente"
            >
              <ChevronRight aria-hidden />
            </button>
          </div>
        </div>
        <ul className="-mx-1 flex snap-x gap-2 overflow-x-auto px-1 pb-2">
          {visibles.map((d) => {
            const p = partesDia(d.fecha);
            const sel = d.fecha === fecha;
            const disponible = d.estado === "disponible";
            const etiqueta = d.estado === "sin_atencion" ? "Sin atención" : d.estado === "completo" ? "Completo" : `${d.libres} libres`;
            return (
              <li key={d.fecha} className="snap-start">
                <button
                  type="button"
                  disabled={!disponible}
                  onClick={() => onFecha(d.fecha)}
                  aria-pressed={sel}
                  aria-label={`${p.largo}: ${etiqueta}`}
                  className={`flex h-24 w-[4.4rem] flex-col items-center justify-center rounded-2xl text-center transition ${
                    sel
                      ? "bg-noche text-marfil shadow-lg"
                      : disponible
                        ? "bg-white ring-1 ring-noche/10 hover:ring-naranja"
                        : "bg-noche/5 text-noche/40"
                  }`}
                >
                  <span className="text-xs font-semibold uppercase">{p.semana}</span>
                  <span className={`titular text-3xl ${sel ? "text-naranja" : ""}`}>{p.dia}</span>
                  <span className={`mt-0.5 text-[0.65rem] font-semibold leading-tight ${disponible ? (sel ? "text-marfil/80" : "text-emerald-700") : ""}`}>
                    {d.estado === "disponible" ? "Libre" : etiqueta}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      </section>

      {fecha && (
        <section aria-label={`Horas del ${partesDia(fecha).largo}`} className="flex flex-col gap-4">
          <h2 className="text-lg font-bold">{capitalizar(partesDia(fecha).largo)}</h2>
          {huecos === null || huecos.estado === "cargando" ? (
            <Cargando texto="Calculando horas libres…" />
          ) : huecos.estado === "error" ? (
            <Aviso accion={<BotonReintentar onClick={onReintentarHuecos} />}>{huecos.mensaje}</Aviso>
          ) : (
            <Franjas huecos={huecos.datos} zona={zona} hueco={hueco} onHueco={onHueco} />
          )}
          {huecos?.estado === "listo" && !huecos.datos.some((h) => h.libre) && (
            <Aviso
              tono="info"
              accion={
                siguiente ? (
                  <button type="button" onClick={() => onFecha(siguiente.fecha)} className="min-h-11 self-start rounded-lg bg-noche px-4 font-semibold text-marfil">
                    Ver el {partesDia(siguiente.fecha).largo}
                  </button>
                ) : undefined
              }
            >
              {diaActual?.estado === "sin_atencion" ? "Ese día no atendemos." : "Ya no quedan horas libres este día."}
            </Aviso>
          )}
          {hueco && cualquiera && hueco.barberoNombre && (
            <p className="flex items-center gap-2 rounded-xl bg-naranja/10 p-3 text-sm" aria-live="polite">
              <UserCheck size={18} className="text-naranja" aria-hidden />
              Te atenderá <strong>{hueco.barberoNombre}</strong> · {formatoSoles(hueco.precio!)}
            </p>
          )}
        </section>
      )}
    </div>
  );
}

function Franjas({ huecos, zona, hueco, onHueco }: { huecos: Hueco[]; zona: string; hueco: Hueco | null; onHueco: (h: Hueco) => void }) {
  const manana = huecos.filter((h) => horaDelDia(h.inicio, zona) < 12);
  const tarde = huecos.filter((h) => horaDelDia(h.inicio, zona) >= 12);
  const grupo = (titulo: string, Icono: typeof Sun, lista: Hueco[]) =>
    lista.length > 0 && (
      <div>
        <h3 className="mb-2 flex items-center gap-2 text-sm font-bold uppercase tracking-wider text-noche/60">
          <Icono size={16} aria-hidden /> {titulo}
        </h3>
        <ul className="grid grid-cols-3 gap-2 sm:grid-cols-4 md:grid-cols-5">
          {lista.map((h) => {
            const sel = hueco?.inicio === h.inicio && hueco.barberoId === h.barberoId;
            const texto = hora12(h.inicio, zona);
            return (
              <li key={h.inicio}>
                <button
                  type="button"
                  disabled={!h.libre}
                  aria-pressed={sel}
                  aria-label={h.libre ? texto : `${texto}, no disponible`}
                  onClick={() => onHueco(h)}
                  className={`min-h-12 w-full rounded-xl px-2 text-sm font-bold transition ${
                    sel
                      ? "bg-naranja text-noche shadow-md"
                      : h.libre
                        ? "bg-white ring-1 ring-noche/15 hover:ring-naranja"
                        : "bg-noche/5 text-noche/35 line-through"
                  }`}
                >
                  {texto}
                </button>
              </li>
            );
          })}
        </ul>
      </div>
    );
  return (
    <div className="flex flex-col gap-4">
      {grupo("Mañana", Sun, manana)}
      {grupo("Tarde", Moon, tarde)}
    </div>
  );
}
