import { connection } from "next/server";
import { Campo, Flash, Tarjeta, Titulo, claseBoton, claseBotonNaranja, claseInput, flashDe } from "@/components/admin/ui";
import { Retrato } from "@/components/reserva/Retrato";
import { requerirActorPagina } from "@/lib/server/personal";
import { listarCatalogoAdmin } from "@/lib/server/admin";
import { accionBarbero, accionOferta } from "@/app/admin/acciones";

export default async function Barberos({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await connection();
  await requerirActorPagina(["admin"]);
  const { barberos, servicios, ofertas, sedes } = await listarCatalogoAdmin();
  const formBarbero = (b?: (typeof barberos)[number]) => (
    <form action={accionBarbero} className="grid gap-3 md:grid-cols-[110px_1fr_1fr]">
      {b && <input type="hidden" name="id" value={b.id} />}
      <div className="aspect-[3/4] overflow-hidden rounded-xl bg-gradient-to-b from-naranja to-noche md:row-span-3">
        <Retrato nombre={b?.nombre ?? "Nuevo"} fotoUrl={b?.fotoUrl ?? null} tamanoIniciales="text-4xl" />
      </div>
      <Campo etiqueta="Nombre"><input name="nombre" defaultValue={b?.nombre} required maxLength={60} className={claseInput} /></Campo>
      <Campo etiqueta="Especialidad"><input name="especialidad" defaultValue={b?.especialidad ?? ""} maxLength={80} className={claseInput} /></Campo>
      <Campo etiqueta="Sede">
        <select name="sedeId" defaultValue={b?.sedeId} className={claseInput}>
          {sedes.map((s) => <option key={s.id} value={s.id}>{s.nombre}</option>)}
        </select>
      </Campo>
      <Campo etiqueta="Fotografía" ayuda="Retrato autorizado. JPG, PNG o WebP, hasta 2 MB.">
        <input name="foto" type="file" accept="image/jpeg,image/png,image/webp" className="text-sm" />
      </Campo>
      <div className="flex flex-wrap items-center gap-4 text-sm font-semibold">
        <label className="flex min-h-11 items-center gap-2"><input type="checkbox" name="activo" defaultChecked={b?.activo ?? true} /> Activo</label>
        {b?.fotoUrl && <label className="flex min-h-11 items-center gap-2"><input type="checkbox" name="quitarFoto" /> Quitar foto</label>}
      </div>
      <button type="submit" className={`${claseBotonNaranja} md:col-start-2 md:justify-self-start`}>{b ? "Guardar" : "Crear barbero"}</button>
    </form>
  );
  return (
    <>
      <Flash {...flashDe(await searchParams)} />
      <Titulo>Barberos</Titulo>
      <p className="mb-4 text-sm text-noche/70">Un barbero con citas no se borra: desactívalo. Cambiar una tarifa no modifica el precio de citas ya agendadas.</p>
      <div className="flex flex-col gap-4">
        {barberos.map((b) => (
          <Tarjeta key={b.id}>
            {formBarbero(b)}
            <h3 className="mb-2 mt-5 text-sm font-bold uppercase tracking-wider text-noche/60">Servicios que ofrece</h3>
            <ul className="flex flex-col gap-2">
              {servicios.map((s) => {
                const o = ofertas.find((x) => x.barberoId === b.id && x.servicioId === s.id);
                return (
                  <li key={s.id}>
                    <form action={accionOferta} className="grid grid-cols-2 items-end gap-2 rounded-xl bg-marfil p-2 md:grid-cols-[1fr_120px_120px_auto_auto]">
                      <input type="hidden" name="barberoId" value={b.id} />
                      <input type="hidden" name="servicioId" value={s.id} />
                      <p className="col-span-2 text-sm font-semibold md:col-span-1">{s.nombre}{!s.activo && " (servicio inactivo)"}</p>
                      <Campo etiqueta="Precio S/"><input name="precio" defaultValue={o?.precio ?? ""} required inputMode="decimal" pattern="\d{1,8}([.,]\d{1,2})?" className={claseInput} /></Campo>
                      <Campo etiqueta="Minutos"><input name="duracion" type="number" min={5} max={480} defaultValue={o?.duracion ?? 30} required className={claseInput} /></Campo>
                      <label className="flex min-h-11 items-center gap-2 text-sm"><input type="checkbox" name="activo" defaultChecked={o?.activo ?? false} /> Ofrece</label>
                      <button className={claseBoton}>Guardar</button>
                    </form>
                  </li>
                );
              })}
            </ul>
          </Tarjeta>
        ))}
        <Tarjeta><p className="mb-3 font-bold">Nuevo barbero</p>{formBarbero()}</Tarjeta>
      </div>
    </>
  );
}
