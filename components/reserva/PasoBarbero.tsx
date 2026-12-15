"use client";
import { useRef } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { ChevronLeft, ChevronRight, MessageCircle, Users } from "lucide-react";
import { Retrato } from "@/components/reserva/Retrato";
import type { BarberoCat } from "@/lib/tipos";

export function PasoBarbero({
  barberos,
  indice,
  onIndice,
  seleccion,
  onCualquiera,
  ayudaUrl,
}: {
  barberos: BarberoCat[];
  indice: number;
  onIndice: (i: number) => void;
  seleccion: string | null;
  onCualquiera: () => void;
  ayudaUrl: string | null;
}) {
  const reducir = useReducedMotion();
  const inicioX = useRef<number | null>(null);
  const actual = barberos[indice];
  const total = barberos.length;
  const mover = (d: number) => onIndice((indice + d + total) % total);

  if (!actual) return null;
  return (
    <div className="flex flex-col gap-4">
      <div
        role="group"
        aria-roledescription="carrusel"
        aria-label="Barberos disponibles. Usa las flechas para cambiar."
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === "ArrowRight") {
            e.preventDefault();
            mover(1);
          } else if (e.key === "ArrowLeft") {
            e.preventDefault();
            mover(-1);
          }
        }}
        onPointerDown={(e) => (inicioX.current = e.clientX)}
        onPointerUp={(e) => {
          if (inicioX.current === null) return;
          const dx = e.clientX - inicioX.current;
          inicioX.current = null;
          if (Math.abs(dx) > 45) mover(dx < 0 ? 1 : -1);
        }}
        className="relative touch-pan-y select-none overflow-hidden rounded-3xl bg-gradient-to-b from-naranja via-naranja to-noche shadow-xl"
      >
        <div className="relative aspect-[4/5] sm:aspect-[16/11] lg:aspect-[16/10]">
          <AnimatePresence mode="popLayout" initial={false}>
            <motion.div
              key={actual.id}
              className="absolute inset-0"
              initial={reducir ? { opacity: 0 } : { opacity: 0, x: 40 }}
              animate={{ opacity: 1, x: 0 }}
              exit={reducir ? { opacity: 0 } : { opacity: 0, x: -40 }}
              transition={{ duration: reducir ? 0 : 0.25, ease: "easeOut" }}
            >
              {actual.fotoUrl ? (
                <img src={actual.fotoUrl} alt={`Retrato de ${actual.nombre}`} className="h-full w-full object-cover object-top" draggable={false} />
              ) : (
                <div className="flex h-full items-start justify-center pt-[12%]">
                  <div className="aspect-square w-1/2 max-w-64 overflow-hidden rounded-full ring-8 ring-noche/15">
                    <Retrato nombre={actual.nombre} fotoUrl={null} tamanoIniciales="text-8xl" />
                  </div>
                </div>
              )}
            </motion.div>
          </AnimatePresence>
          <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-transparent via-transparent to-noche/95" aria-hidden />
          <div className="absolute inset-x-0 bottom-0 p-5 text-marfil" aria-live="polite">
            <p className="text-sm font-semibold uppercase tracking-widest text-naranja-suave">
              Barbero {String(indice + 1).padStart(2, "0")} / {String(total).padStart(2, "0")}
            </p>
            <h2 className="titular mt-1 break-words text-6xl sm:text-7xl">{actual.nombre}</h2>
            {actual.especialidad && <p className="mt-1 text-base text-marfil/85">{actual.especialidad}</p>}
            {seleccion === actual.id && (
              <p className="mt-2 inline-flex rounded-full bg-naranja px-3 py-1 text-sm font-bold text-noche">Seleccionado</p>
            )}
          </div>
          {total > 1 && (
            <>
              <button type="button" onClick={() => mover(-1)} className="absolute left-2 top-1/3 grid h-11 w-11 place-items-center rounded-full bg-noche/40 text-marfil backdrop-blur hover:bg-noche/60" aria-label="Barbero anterior">
                <ChevronLeft aria-hidden />
              </button>
              <button type="button" onClick={() => mover(1)} className="absolute right-2 top-1/3 grid h-11 w-11 place-items-center rounded-full bg-noche/40 text-marfil backdrop-blur hover:bg-noche/60" aria-label="Barbero siguiente">
                <ChevronRight aria-hidden />
              </button>
            </>
          )}
        </div>
      </div>

      {total > 1 && (
        <nav aria-label="Elegir barbero por número" className="flex flex-wrap gap-2">
          {barberos.map((b, i) => (
            <button
              key={b.id}
              type="button"
              onClick={() => onIndice(i)}
              aria-current={i === indice ? "true" : undefined}
              aria-label={`${String(i + 1).padStart(2, "0")}: ${b.nombre}`}
              className={`titular grid h-12 min-w-12 place-items-center rounded-xl px-3 text-2xl transition ${
                i === indice ? "bg-noche text-naranja" : "bg-white text-noche ring-1 ring-noche/10 hover:ring-naranja"
              }`}
            >
              {String(i + 1).padStart(2, "0")}
            </button>
          ))}
        </nav>
      )}

      <button
        type="button"
        onClick={onCualquiera}
        aria-pressed={seleccion === "cualquiera"}
        className={`flex min-h-16 items-center gap-4 rounded-2xl border-2 border-dashed p-4 text-left transition ${
          seleccion === "cualquiera" ? "border-naranja bg-naranja/10" : "border-noche/20 bg-white hover:border-naranja"
        }`}
      >
        <span className="grid h-12 w-12 shrink-0 place-items-center rounded-xl bg-noche text-naranja"><Users aria-hidden /></span>
        <span>
          <span className="block font-bold">Cualquier barbero</span>
          <span className="block text-sm text-noche/70">Te asignamos al profesional libre en la hora que elijas.</span>
        </span>
      </button>

      {ayudaUrl && (
        <a href={ayudaUrl} className="inline-flex min-h-11 items-center gap-2 self-start text-sm font-semibold text-noche/70 underline-offset-4 hover:text-noche hover:underline">
          <MessageCircle size={16} aria-hidden /> Ayuda por WhatsApp
        </a>
      )}
    </div>
  );
}
