import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Flash, InsigniaEstado, Tarjeta, Titulo, claseBoton, claseBotonNaranja, claseInput, flashDe } from "@/components/admin/ui";
import { SelectorHoras } from "@/components/admin/SelectorHoras";
import { requerirActorPagina, verificarAccesoCita } from "@/lib/server/personal";
import { obtenerCita } from "@/lib/server/citas";
import { huecosDelDia } from "@/lib/server/disponibilidad";
import { capitalizar, fechaEnZona, fechaLarga, formatoSoles, rangoHoras } from "@/lib/formato";
import { reprogramarDesdePanel } from "@/app/admin/acciones";

export default async function MoverCita({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await connection();
  const actor = await requerirActorPagina();
  const { id } = await params;
  if (!/^\d{1,18}$/.test(id)) notFound();
  try {
    await verificarAccesoCita(actor, id);
  } catch {
    notFound();
  }
  const cita = await obtenerCita(id);
  if (!cita) notFound();
  const sp = await searchParams;
  const fecha = typeof sp.fecha === "string" && /^\d{4}-\d{2}-\d{2}$/.test(sp.fecha) ? sp.fecha : fechaEnZona(cita.inicio, cita.sede.zona);
  const tarifa = typeof sp.tarifa === "string" && /^\d+(\.\d{1,2})?$/.test(sp.tarifa) ? sp.tarifa : null;
  const huecos = await huecosDelDia({ sedeId: cita.sede.id, servicioId: cita.servicio.id, barberoId: cita.barbero.id }, fecha);
  const editable = cita.estado === "agendada" || cita.estado === "confirmada";

  return (
    <>
      <Flash {...flashDe(sp)} />
      <Titulo>Mover cita N.° {cita.id}</Titulo>
      <Tarjeta className="mb-4 text-sm">
        <p className="font-bold">{cita.cliente.nombre} · {cita.servicio.nombre} con {cita.barbero.nombre}</p>
        <p>{capitalizar(fechaLarga(cita.inicio, cita.sede.zona))}, {rangoHoras(cita.inicio, cita.fin, cita.sede.zona)} · {formatoSoles(cita.precio)}</p>
        <p className="mt-1"><InsigniaEstado estado={cita.estado} /></p>
      </Tarjeta>
      {!editable ? (
        <p className="text-noche/70">Esta cita ya no se puede mover.</p>
      ) : (
        <Tarjeta>
          <form method="get" className="mb-4 flex items-end gap-2">
            <label className="flex flex-col gap-1 text-sm font-semibold">Nueva fecha<input type="date" name="fecha" defaultValue={fecha} className={claseInput} /></label>
            <button className={claseBoton}>Ver horas</button>
          </form>
          <form action={reprogramarDesdePanel} className="flex flex-col gap-4">
            <input type="hidden" name="citaId" value={cita.id} />
            <input type="hidden" name="version" value={cita.version} />
            <input type="hidden" name="fecha" value={fecha} />
            {tarifa && (
              <div className="rounded-xl bg-amber-50 p-3 text-sm ring-1 ring-amber-200">
                La tarifa vigente es <strong>{formatoSoles(tarifa)}</strong> (la cita tenía {formatoSoles(cita.precio)}). Al mover se aplicará la tarifa vigente.
                <input type="hidden" name="tarifaAceptada" value={tarifa} />
              </div>
            )}
            <SelectorHoras huecos={huecos} zona={cita.sede.zona} />
            <p className="text-xs text-noche/60">Si el cliente tiene WhatsApp, se le pedirá confirmar de nuevo y los botones anteriores dejarán de valer.</p>
            <button type="submit" className={`${claseBotonNaranja} self-start`}>{tarifa ? `Aceptar ${formatoSoles(tarifa)} y mover` : "Mover cita"}</button>
          </form>
        </Tarjeta>
      )}
    </>
  );
}
