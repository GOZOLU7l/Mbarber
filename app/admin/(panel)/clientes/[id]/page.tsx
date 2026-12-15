import { notFound } from "next/navigation";
import { connection } from "next/server";
import { InsigniaEstado, Tarjeta, Titulo } from "@/components/admin/ui";
import { requerirActorPagina } from "@/lib/server/personal";
import { historialCliente } from "@/lib/server/admin";
import { capitalizar, fechaLarga, formatoSoles, rangoHoras } from "@/lib/formato";
import type { EstadoCita } from "@/lib/tipos";

export default async function Cliente({ params }: { params: Promise<{ id: string }> }) {
  await connection();
  const actor = await requerirActorPagina();
  const { id } = await params;
  if (!/^\d{1,18}$/.test(id)) notFound();
  const h = await historialCliente(actor, id);
  if (!h) notFound();
  return (
    <>
      <Titulo>{h.cliente.nombre}</Titulo>
      <Tarjeta className="mb-4 text-sm">
        <p>WhatsApp verificado: {h.cliente.whatsapp ?? "—"}</p>
        {h.cliente.telefono && <p>Teléfono de contacto (no verificado): {h.cliente.telefono}</p>}
        <p>Origen: {h.cliente.origen === "local" ? "registrado en el local" : "WhatsApp"}</p>
      </Tarjeta>
      <Tarjeta>
        <h2 className="mb-2 font-bold">Historial</h2>
        <ul className="divide-y divide-noche/5 text-sm">
          {h.citas.map((c) => (
            <li key={c.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
              <span>{capitalizar(fechaLarga(c.inicio, c.zona, true))} · {rangoHoras(c.inicio, c.fin, c.zona)} · {c.servicio} con {c.barbero}</span>
              <span className="flex items-center gap-2">{formatoSoles(c.precio)} <InsigniaEstado estado={c.estado as EstadoCita} /></span>
            </li>
          ))}
        </ul>
      </Tarjeta>
    </>
  );
}
