import Link from "next/link";
import { connection } from "next/server";
import { Flash, Tarjeta, Titulo, claseBoton, claseBotonSec, flashDe } from "@/components/admin/ui";
import { requerirActorPagina } from "@/lib/server/personal";
import { contadoresMensajes, listarMensajes, solicitudesAyuda } from "@/lib/server/admin";
import { enmascararTelefono, fechaLarga, hora12 } from "@/lib/formato";
import { estadoWhatsApp } from "@/lib/env";
import { accionMensaje } from "@/app/admin/acciones";

const TIPOS: Record<string, string> = {
  solicitud: "Pedido de confirmación",
  comprobante: "Tarjeta de cita",
  cambio: "Cambio de cita",
  cancelacion: "Cancelación",
  menu: "Menú",
  enlace_reserva: "Enlace de reserva",
  enlace_gestion: "Enlace de gestión",
  elegir_cita: "Elegir cita",
  ubicaciones: "Ubicaciones",
  ayuda: "Ayuda",
  pedir_nombre: "Pedir nombre",
  texto: "Texto",
};

export default async function Mensajes({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await connection();
  const actor = await requerirActorPagina(["admin"]);
  const sp = await searchParams;
  const filtro = sp.filtro === "problemas" ? "problemas" : "todos";
  const [lista, c, ayuda] = await Promise.all([listarMensajes(actor, filtro), contadoresMensajes(), solicitudesAyuda(actor)]);
  const wa = estadoWhatsApp();
  return (
    <>
      <Flash {...flashDe(sp)} />
      <Titulo
        accion={
          <form action={accionMensaje}>
            <button name="accion" value="procesar" className={claseBoton} disabled={wa.modo === "off"}>Enviar pendientes ahora</button>
          </form>
        }
      >
        Mensajes
      </Titulo>
      <p className="mb-4 text-sm text-noche/70">
        Modo de WhatsApp: <strong>{wa.modo}</strong>. {c.pendientes} en cola · {c.fallidos} fallidos (7 días) · {c.inciertos} por conciliar. No se muestran
        contenidos ni enlaces activos.
      </p>

      {ayuda.length > 0 && (
        <Tarjeta className="mb-4">
          <h2 className="mb-2 font-bold">Pedidos de ayuda</h2>
          <ul className="divide-y divide-noche/5 text-sm">
            {ayuda.map((a) => (
              <li key={a.whatsapp} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <span>{a.nombre ?? "Sin nombre"} · {a.whatsapp} · desde {hora12(a.desde)} del {fechaLarga(a.desde)}</span>
                <form action={accionMensaje}>
                  <input type="hidden" name="whatsapp" value={a.whatsapp} />
                  <button name="accion" value="ayuda" className={claseBotonSec}>Marcar atendido</button>
                </form>
              </li>
            ))}
          </ul>
        </Tarjeta>
      )}

      <div className="mb-3 flex gap-2">
        <Link href="/admin/mensajes" className={claseBotonSec} aria-current={filtro === "todos" ? "page" : undefined}>Todos</Link>
        <Link href="/admin/mensajes?filtro=problemas" className={claseBotonSec} aria-current={filtro === "problemas" ? "page" : undefined}>Con problemas</Link>
      </div>
      <Tarjeta className="overflow-x-auto">
        <table className="w-full min-w-[720px] text-left text-sm">
          <thead className="text-xs uppercase text-noche/50">
            <tr><th className="py-2">Creado</th><th>Tipo</th><th>Destino</th><th>Estado</th><th>Intentos</th><th>Detalle</th><th /></tr>
          </thead>
          <tbody className="divide-y divide-noche/5">
            {lista.map((m) => (
              <tr key={`${m.tabla}-${m.id}`}>
                <td className="py-2">{hora12(m.creado)} {fechaLarga(m.creado).split(" ").slice(1).join(" ")}</td>
                <td>{TIPOS[m.tipo] ?? m.tipo}{m.citaId && <span className="text-noche/50"> · cita {m.citaId}</span>}</td>
                <td>{enmascararTelefono(m.destino)}</td>
                <td className={m.estado === "fallido" ? "font-bold text-red-700" : m.incierto ? "font-bold text-amber-700" : ""}>{m.incierto ? "incierto" : m.estado}</td>
                <td>{m.intentos}</td>
                <td className="max-w-64 truncate text-xs text-noche/60" title={m.error ?? ""}>{m.error ?? ""}</td>
                <td>
                  <form action={accionMensaje} className="flex gap-1">
                    <input type="hidden" name="tabla" value={m.tabla} />
                    <input type="hidden" name="id" value={m.id} />
                    {m.incierto ? (
                      <>
                        <button name="accion" value="salio" className={claseBotonSec}>Sí salió</button>
                        <button name="accion" value="no_salio" className={claseBotonSec}>No salió</button>
                      </>
                    ) : (m.estado === "fallido" || (m.estado === "pendiente" && m.intentos > 0)) ? (
                      <button name="accion" value="reintentar" className={claseBotonSec}>Reintentar</button>
                    ) : null}
                  </form>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Tarjeta>
    </>
  );
}
