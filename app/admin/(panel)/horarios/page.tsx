import { connection } from "next/server";
import { Campo, Flash, Tarjeta, Titulo, claseBoton, claseBotonNaranja, claseBotonSec, claseInput, flashDe } from "@/components/admin/ui";
import { requerirActorPagina } from "@/lib/server/personal";
import { generarTurnos, listarTurnos, listarCatalogoAdmin } from "@/lib/server/admin";
import { capitalizar, fechaEnZona, fechaLarga, rangoHoras, sumarDias } from "@/lib/formato";
import { accionEliminarTurno, accionTurnos } from "@/app/admin/acciones";

const DIAS = ["Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom"];

export default async function Horarios({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await connection();
  const actor = await requerirActorPagina(["admin"]);
  const sp = await searchParams;
  const s = (k: string) => (typeof sp[k] === "string" ? (sp[k] as string) : "");
  const { barberos } = await listarCatalogoAdmin();
  const hoy = fechaEnZona(new Date());
  const barberoId = s("barbero") || barberos[0]?.id || "";
  const fechaDesde = s("fechaDesde") || hoy;
  const fechaHasta = s("fechaHasta") || sumarDias(hoy, 13);
  const dias = s("dias") ? s("dias").split(",").map(Number) : [1, 2, 3, 4, 5, 6];
  const tramos = (s("tramos") || "09:00-13:00,14:00-19:00").split(",").map((t) => {
    const [desde = "", hasta = ""] = t.split("-");
    return { desde, hasta };
  });

  let previa: Awaited<ReturnType<typeof generarTurnos>> | null = null;
  let errorPrevia: string | null = null;
  if (s("vista") === "previa" && barberoId) {
    try {
      previa = await generarTurnos(actor, { barberoId, desde: fechaDesde, hasta: fechaHasta, dias, tramos }, false);
    } catch (e) {
      errorPrevia = e instanceof Error ? e.message : "Datos inválidos";
    }
  }
  const turnos = await listarTurnos(actor, s("ver") || null, hoy);

  return (
    <>
      <Flash {...flashDe(sp)} error={flashDe(sp).error ?? errorPrevia ?? undefined} />
      <Titulo>Horarios</Titulo>
      <Tarjeta className="mb-6">
        <h2 className="mb-3 font-bold">Generar turnos por rango de fechas</h2>
        <form action={accionTurnos} className="grid gap-3 md:grid-cols-3">
          <Campo etiqueta="Barbero">
            <select name="barberoId" defaultValue={barberoId} className={claseInput}>
              {barberos.filter((b) => b.activo).map((b) => <option key={b.id} value={b.id}>{b.nombre}</option>)}
            </select>
          </Campo>
          <Campo etiqueta="Desde"><input type="date" name="fechaDesde" defaultValue={fechaDesde} required className={claseInput} /></Campo>
          <Campo etiqueta="Hasta"><input type="date" name="fechaHasta" defaultValue={fechaHasta} required className={claseInput} /></Campo>
          <fieldset className="md:col-span-3">
            <legend className="mb-1 text-sm font-semibold">Días</legend>
            <div className="flex flex-wrap gap-2">
              {DIAS.map((d, i) => (
                <label key={d} className="flex min-h-11 items-center gap-2 rounded-lg px-3 text-sm ring-1 ring-noche/15 has-[:checked]:bg-naranja/20">
                  <input type="checkbox" name="dias" value={i + 1} defaultChecked={dias.includes(i + 1)} /> {d}
                </label>
              ))}
            </div>
          </fieldset>
          <fieldset className="md:col-span-3">
            <legend className="mb-1 text-sm font-semibold">Tramos (el espacio entre tramos es el descanso)</legend>
            <div className="grid gap-2 md:grid-cols-3">
              {[0, 1, 2].map((i) => (
                <div key={i} className="flex items-center gap-2">
                  <input type="time" name={`desde${i + 1}`} defaultValue={tramos[i]?.desde} aria-label={`Inicio tramo ${i + 1}`} className={claseInput} />
                  <span>a</span>
                  <input type="time" name={`hasta${i + 1}`} defaultValue={tramos[i]?.hasta} aria-label={`Fin tramo ${i + 1}`} className={claseInput} />
                </div>
              ))}
            </div>
          </fieldset>
          <div className="flex gap-2 md:col-span-3">
            <button name="modo" value="previa" className={claseBotonSec}>Vista previa</button>
            <button name="modo" value="generar" className={claseBotonNaranja}>Generar turnos</button>
          </div>
        </form>
        {previa && (
          <div className="mt-4">
            <p className="mb-2 text-sm">
              {previa.propuestas.filter((p) => !p.conflicto).length} turnos nuevos · {previa.propuestas.filter((p) => p.conflicto).length} se cruzan con
              turnos existentes y se omitirán.
            </p>
            <ul className="grid max-h-72 gap-1 overflow-y-auto text-sm md:grid-cols-2">
              {previa.propuestas.map((p) => (
                <li key={p.inicio.toISOString()} className={p.conflicto ? "text-red-700 line-through" : ""}>
                  {capitalizar(fechaLarga(p.inicio))} · {rangoHoras(p.inicio, p.fin)} {p.conflicto && "(conflicto)"}
                </li>
              ))}
            </ul>
          </div>
        )}
      </Tarjeta>

      <Tarjeta>
        <form method="get" className="mb-3 flex items-end gap-2">
          <Campo etiqueta="Ver turnos de">
            <select name="ver" defaultValue={s("ver")} className={claseInput}>
              <option value="">Todos</option>
              {barberos.map((b) => <option key={b.id} value={b.id}>{b.nombre}</option>)}
            </select>
          </Campo>
          <button className={claseBoton}>Ver</button>
        </form>
        <p className="mb-2 text-sm text-noche/60">Próximos 14 días. Un turno con citas no se elimina.</p>
        <ul className="divide-y divide-noche/5 text-sm">
          {turnos.map((t) => (
            <li key={t.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
              <span>
                <strong>{t.barbero}</strong> · {capitalizar(fechaLarga(t.inicio, t.zona))} · {rangoHoras(t.inicio, t.fin, t.zona)} · {t.citas} cita(s)
              </span>
              {t.citas === 0 && (
                <form action={accionEliminarTurno}>
                  <input type="hidden" name="horarioId" value={t.id} />
                  <button className={`${claseBotonSec} text-red-700`}>Eliminar</button>
                </form>
              )}
            </li>
          ))}
          {turnos.length === 0 && <li className="py-4 text-center text-noche/60">Sin turnos en los próximos días.</li>}
        </ul>
      </Tarjeta>
    </>
  );
}
