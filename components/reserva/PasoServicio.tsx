"use client";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { Check, Clock, Scissors } from "lucide-react";
import { Retrato } from "@/components/reserva/Retrato";
import { rangoDuracion, rangoSoles } from "@/lib/formato";

export interface OfertaVista {
  servicioId: string;
  nombre: string;
  descripcion: string | null;
  imagenUrl: string | null;
  precioMin: string;
  precioMax: string;
  durMin: number;
  durMax: number;
}

export function PasoServicio({
  barbero,
  ofertas,
  seleccion,
  onElegir,
  onCambiarBarbero,
}: {
  barbero: { nombre: string; fotoUrl: string | null; cualquiera: boolean };
  ofertas: OfertaVista[];
  seleccion: string | null;
  onElegir: (id: string) => void;
  onCambiarBarbero: () => void;
}) {
  const reducir = useReducedMotion();
  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center gap-3 rounded-2xl bg-noche p-3 text-marfil">
        <div className="h-14 w-14 shrink-0 overflow-hidden rounded-xl bg-gradient-to-b from-naranja to-noche">
          {barbero.cualquiera ? (
            <div className="rayas grid h-full place-items-center bg-noche-2"><span className="titular text-2xl text-naranja">★</span></div>
          ) : (
            <Retrato nombre={barbero.nombre} fotoUrl={barbero.fotoUrl} tamanoIniciales="text-2xl" />
          )}
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-xs uppercase tracking-wider text-marfil/60">Tu barbero</p>
          <p className="titular truncate text-3xl">{barbero.cualquiera ? "Cualquier barbero" : barbero.nombre}</p>
        </div>
        <button type="button" onClick={onCambiarBarbero} className="min-h-11 rounded-lg px-3 text-sm font-bold text-naranja underline-offset-4 hover:underline">
          Cambiar
        </button>
      </div>

      {ofertas.length === 0 ? (
        <p className="rounded-xl bg-white p-6 text-center text-noche/70">Este barbero no tiene servicios disponibles ahora.</p>
      ) : (
        <ul className="flex flex-col gap-3" aria-label="Servicios">
          {ofertas.map((o) => {
            const activo = o.servicioId === seleccion;
            return (
              <li key={o.servicioId}>
                <button
                  type="button"
                  aria-pressed={activo}
                  onClick={() => onElegir(o.servicioId)}
                  className={`w-full overflow-hidden rounded-2xl bg-white text-left shadow-sm ring-2 transition ${activo ? "ring-naranja" : "ring-transparent hover:ring-noche/15"}`}
                >
                  <div className="flex items-start gap-3 p-4">
                    <span className={`mt-1 grid h-6 w-6 shrink-0 place-items-center rounded-full border-2 ${activo ? "border-naranja bg-naranja text-noche" : "border-noche/25"}`} aria-hidden>
                      {activo && <Check size={14} strokeWidth={3} />}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-lg font-bold">{o.nombre}</span>
                      {o.descripcion && <span className="mt-0.5 block text-sm text-noche/70">{o.descripcion}</span>}
                      <span className="mt-2 inline-flex items-center gap-1 text-sm text-noche/60">
                        <Clock size={14} aria-hidden /> {rangoDuracion(o.durMin, o.durMax)}
                      </span>
                    </span>
                    <span className="titular shrink-0 text-right text-3xl text-noche">{rangoSoles(o.precioMin, o.precioMax)}</span>
                  </div>
                  <AnimatePresence initial={false}>
                    {activo && (
                      <motion.div
                        initial={reducir ? { opacity: 0 } : { height: 0, opacity: 0 }}
                        animate={reducir ? { opacity: 1 } : { height: "auto", opacity: 1 }}
                        exit={reducir ? { opacity: 0 } : { height: 0, opacity: 0 }}
                        transition={{ duration: reducir ? 0 : 0.22 }}
                        className="overflow-hidden"
                      >
                        <div className="aspect-[16/9] bg-noche">
                          {o.imagenUrl ? (
                            <img src={o.imagenUrl} alt={`Referencia de ${o.nombre}`} className="h-full w-full object-cover" />
                          ) : (
                            <div className="rayas grid h-full place-items-center bg-noche-2 text-marfil/70">
                              <span className="flex flex-col items-center gap-2 text-sm"><Scissors className="text-naranja" size={36} aria-hidden /> Imagen de referencia pendiente</span>
                            </div>
                          )}
                        </div>
                        {barbero.cualquiera && o.precioMin !== o.precioMax && (
                          <p className="bg-naranja/10 px-4 py-2 text-sm">El precio final depende del barbero asignado. Lo verás antes de confirmar.</p>
                        )}
                      </motion.div>
                    )}
                  </AnimatePresence>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
