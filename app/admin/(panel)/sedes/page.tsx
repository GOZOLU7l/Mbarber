import { connection } from "next/server";
import { Campo, Flash, Tarjeta, Titulo, claseBotonNaranja, claseInput, flashDe } from "@/components/admin/ui";
import { requerirActorPagina } from "@/lib/server/personal";
import { listarCatalogoAdmin } from "@/lib/server/admin";
import { accionSede } from "@/app/admin/acciones";

type Sede = Awaited<ReturnType<typeof listarCatalogoAdmin>>["sedes"][number];

function FormSede({ s }: { s?: Sede }) {
  return (
    <form action={accionSede} className="grid gap-3 md:grid-cols-2">
      {s && <input type="hidden" name="id" value={s.id} />}
      <Campo etiqueta="Nombre"><input name="nombre" defaultValue={s?.nombre} required maxLength={80} className={claseInput} /></Campo>
      <Campo etiqueta="Dirección"><input name="direccion" defaultValue={s?.direccion} required maxLength={200} className={claseInput} /></Campo>
      <Campo etiqueta="Zona horaria" ayuda="Formato IANA, p. ej. America/Lima.">
        <input name="zona" defaultValue={s?.zona ?? "America/Lima"} required className={claseInput} />
      </Campo>
      <Campo etiqueta="Teléfono de contacto" ayuda="Con prefijo, p. ej. +51 987 654 321. Se muestra en «Necesito ayuda».">
        <input name="telefono" defaultValue={s?.telefono ?? ""} inputMode="tel" className={claseInput} />
      </Campo>
      <Campo etiqueta="Enlace de mapa (https)"><input name="mapaUrl" type="url" defaultValue={s?.mapaUrl ?? ""} className={claseInput} /></Campo>
      <label className="flex min-h-11 items-center gap-2 text-sm font-semibold"><input type="checkbox" name="activa" defaultChecked={s?.activa ?? true} /> Activa</label>
      <button type="submit" className={`${claseBotonNaranja} md:col-span-2 md:justify-self-start`}>{s ? "Guardar cambios" : "Crear sede"}</button>
    </form>
  );
}

export default async function Sedes({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await connection();
  await requerirActorPagina(["admin"]);
  const { sedes } = await listarCatalogoAdmin();
  return (
    <>
      <Flash {...flashDe(await searchParams)} />
      <Titulo>Sedes</Titulo>
      <p className="mb-4 text-sm text-noche/70">Las sedes con historial no se borran: desactívalas para ocultarlas de la web.</p>
      <div className="flex flex-col gap-4">
        {sedes.map((s) => (
          <Tarjeta key={s.id}><p className="mb-3 font-bold">{s.nombre} {!s.activa && <span className="text-xs text-red-700">(inactiva)</span>}</p><FormSede s={s} /></Tarjeta>
        ))}
        <Tarjeta><p className="mb-3 font-bold">Nueva sede</p><FormSede /></Tarjeta>
      </div>
    </>
  );
}
