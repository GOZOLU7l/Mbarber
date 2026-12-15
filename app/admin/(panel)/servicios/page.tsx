import { connection } from "next/server";
import { Campo, Flash, Tarjeta, Titulo, claseBotonNaranja, claseInput, flashDe } from "@/components/admin/ui";
import { requerirActorPagina } from "@/lib/server/personal";
import { listarCatalogoAdmin } from "@/lib/server/admin";
import { accionServicio } from "@/app/admin/acciones";

type Servicio = Awaited<ReturnType<typeof listarCatalogoAdmin>>["servicios"][number];

function FormServicio({ s }: { s?: Servicio }) {
  return (
    <form action={accionServicio} className="grid gap-3 md:grid-cols-[120px_1fr_1fr]">
      {s && <input type="hidden" name="id" value={s.id} />}
      <div className="aspect-square overflow-hidden rounded-xl bg-noche/5 md:row-span-3">
        {s?.imagenUrl ? <img src={s.imagenUrl} alt={`Referencia de ${s.nombre}`} className="h-full w-full object-cover" /> : <div className="grid h-full place-items-center text-xs text-noche/40">Sin imagen</div>}
      </div>
      <Campo etiqueta="Nombre"><input name="nombre" defaultValue={s?.nombre} required maxLength={60} className={claseInput} /></Campo>
      <Campo etiqueta="Descripción"><input name="descripcion" defaultValue={s?.descripcion ?? ""} maxLength={200} className={claseInput} /></Campo>
      <Campo etiqueta="Imagen de referencia" ayuda="JPG, PNG o WebP, hasta 2 MB. Solo material propio o autorizado.">
        <input name="imagen" type="file" accept="image/jpeg,image/png,image/webp" className="text-sm" />
      </Campo>
      <div className="flex flex-wrap items-center gap-4 text-sm font-semibold">
        <label className="flex min-h-11 items-center gap-2"><input type="checkbox" name="activo" defaultChecked={s?.activo ?? true} /> Activo</label>
        {s?.imagenUrl && <label className="flex min-h-11 items-center gap-2"><input type="checkbox" name="quitarImagen" /> Quitar imagen</label>}
      </div>
      <button type="submit" className={`${claseBotonNaranja} md:col-start-2 md:justify-self-start`}>{s ? "Guardar" : "Crear servicio"}</button>
    </form>
  );
}

export default async function Servicios({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await connection();
  await requerirActorPagina(["admin"]);
  const { servicios } = await listarCatalogoAdmin();
  return (
    <>
      <Flash {...flashDe(await searchParams)} />
      <Titulo>Servicios</Titulo>
      <p className="mb-4 text-sm text-noche/70">Precio y duración se definen por barbero en «Barberos». «Corte y barba» es un servicio combinado.</p>
      <div className="flex flex-col gap-4">
        {servicios.map((s) => <Tarjeta key={s.id}><FormServicio s={s} /></Tarjeta>)}
        <Tarjeta><p className="mb-3 font-bold">Nuevo servicio</p><FormServicio /></Tarjeta>
      </div>
    </>
  );
}
