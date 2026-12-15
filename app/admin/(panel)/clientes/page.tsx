import Link from "next/link";
import { connection } from "next/server";
import { Flash, Tarjeta, Titulo, claseBoton, claseInput, flashDe } from "@/components/admin/ui";
import { requerirActorPagina } from "@/lib/server/personal";
import { buscarClientes } from "@/lib/server/admin";
import { enmascararTelefono, fechaLarga } from "@/lib/formato";

export default async function Clientes({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await connection();
  const actor = await requerirActorPagina();
  const sp = await searchParams;
  const q = typeof sp.q === "string" ? sp.q : "";
  const lista = await buscarClientes(actor, q);
  return (
    <>
      <Flash {...flashDe(sp)} />
      <Titulo>Clientes</Titulo>
      <form method="get" className="mb-4 flex gap-2">
        <input name="q" defaultValue={q} placeholder="Nombre o últimos dígitos del teléfono" className={claseInput} aria-label="Buscar cliente" />
        <button className={claseBoton}>Buscar</button>
      </form>
      {actor.rol === "barbero" && <p className="mb-3 text-sm text-noche/60">Solo ves clientes con citas contigo.</p>}
      <Tarjeta>
        <ul className="divide-y divide-noche/5">
          {lista.map((c) => (
            <li key={c.id}>
              <Link href={`/admin/clientes/${c.id}`} className="flex min-h-12 flex-wrap items-center justify-between gap-2 py-2 hover:text-naranja">
                <span className="font-semibold">{c.nombre}</span>
                <span className="text-sm text-noche/60">
                  {c.whatsapp ? enmascararTelefono(c.whatsapp) : "registrado en el local"} · {c.citas} cita(s)
                  {c.ultima && ` · última: ${fechaLarga(c.ultima)}`}
                </span>
              </Link>
            </li>
          ))}
          {lista.length === 0 && <li className="py-6 text-center text-noche/60">Sin resultados.</li>}
        </ul>
      </Tarjeta>
    </>
  );
}
