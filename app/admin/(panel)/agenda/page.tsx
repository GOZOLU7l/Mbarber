import Link from "next/link";
import { connection } from "next/server";
import { ChevronLeft, ChevronRight, Plus } from "lucide-react";
import { Flash, InsigniaEstado, Tarjeta, Titulo, claseBoton, claseBotonNaranja, claseBotonSec, claseInput, flashDe, textoEstado } from "@/components/admin/ui";
import { requerirActorPagina } from "@/lib/server/personal";
import { filtrosAgenda, listarAgenda, opcionesFiltros, type FilaAgenda } from "@/lib/server/admin";
import { capitalizar, enmascararTelefono, fechaEnZona, fechaLarga, formatoSoles, rangoHoras, sumarDias } from "@/lib/formato";
import { accionCita } from "@/app/admin/acciones";

export default async function Agenda({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await connection();
  const actor = await requerirActorPagina();
  const sp = await searchParams;
  const limpio = Object.fromEntries(Object.entries(sp).filter(([, v]) => typeof v === "string" && v !== ""));
  const parse = filtrosAgenda.safeParse(limpio);
  const f = parse.success ? parse.data : { vista: "dia" as const };
  const hoy = fechaEnZona(new Date());
  const fecha = f.fecha ?? hoy;
  const [citas, opciones] = await Promise.all([listarAgenda(actor, { ...f, fecha }, hoy), opcionesFiltros(actor)]);
  const paso = f.vista === "semana" ? 7 : 1;
  const enlace = (cambios: Record<string, string | undefined>) => {
    const q = new URLSearchParams();
    for (const [k, v] of Object.entries({ vista: f.vista, fecha, sede: f.sede, barbero: f.barbero, estado: f.estado, ...cambios })) if (v) q.set(k, v);
    return `/admin/agenda?${q}`;
  };
  const regreso = enlace({});
  const porDia = new Map<string, FilaAgenda[]>();
  for (const c of citas) {
    const d = fechaEnZona(c.inicio, c.zona);
    porDia.set(d, [...(porDia.get(d) ?? []), c]);
  }

  return (
    <>
      <Flash {...flashDe(sp)} />
      <Titulo accion={<Link href="/admin/agenda/nueva" className={claseBotonNaranja}><Plus size={18} aria-hidden /> Cita en el local</Link>}>Agenda</Titulo>

      <Tarjeta className="mb-4">
        <form className="grid grid-cols-2 gap-3 md:grid-cols-6" method="get">
          <select name="vista" defaultValue={f.vista} className={claseInput} aria-label="Vista">
            <option value="dia">Día</option>
            <option value="semana">Semana</option>
          </select>
          <input type="date" name="fecha" defaultValue={fecha} className={claseInput} aria-label="Fecha" />
          {actor.rol === "admin" && (
            <>
              <select name="sede" defaultValue={f.sede ?? ""} className={claseInput} aria-label="Sede">
                <option value="">Todas las sedes</option>
                {opciones.sedes.map((s) => <option key={s.id} value={s.id}>{s.nombre}</option>)}
              </select>
              <select name="barbero" defaultValue={f.barbero ?? ""} className={claseInput} aria-label="Barbero">
                <option value="">Todos los barberos</option>
                {opciones.barberos.map((b) => <option key={b.id} value={b.id}>{b.nombre}</option>)}
              </select>
            </>
          )}
          <select name="estado" defaultValue={f.estado ?? ""} className={claseInput} aria-label="Estado">
            <option value="">Todos los estados</option>
            {Object.entries(textoEstado).map(([v, t]) => <option key={v} value={v}>{t}</option>)}
          </select>
          <button type="submit" className={claseBoton}>Filtrar</button>
        </form>
      </Tarjeta>

      <div className="mb-4 flex items-center gap-2">
        <Link href={enlace({ fecha: sumarDias(fecha, -paso) })} className={claseBotonSec} aria-label="Anterior"><ChevronLeft size={18} aria-hidden /></Link>
        <Link href={enlace({ fecha: hoy })} className={claseBotonSec}>Hoy</Link>
        <Link href={enlace({ fecha: sumarDias(fecha, paso) })} className={claseBotonSec} aria-label="Siguiente"><ChevronRight size={18} aria-hidden /></Link>
        <p className="ml-2 font-semibold">
          {capitalizar(fechaLarga(`${fecha}T12:00:00Z`, "UTC"))}
          {paso === 7 && ` — ${fechaLarga(`${sumarDias(fecha, 6)}T12:00:00Z`, "UTC")}`}
        </p>
      </div>

      {citas.length === 0 ? (
        <Tarjeta><p className="py-6 text-center text-noche/60">No hay citas con estos filtros.</p></Tarjeta>
      ) : (
        <div className="flex flex-col gap-6">
          {[...porDia.entries()].map(([dia, lista]) => (
            <section key={dia} aria-label={dia}>
              {paso === 7 && <h2 className="mb-2 font-bold">{capitalizar(fechaLarga(`${dia}T12:00:00Z`, "UTC"))}</h2>}
              <ul className="flex flex-col gap-2">
                {lista.map((c) => (
                  <li key={c.id}>
                    <Tarjeta className="flex flex-col gap-3 md:flex-row md:items-center">
                      <div className="w-40 shrink-0">
                        <p className="titular text-2xl">{rangoHoras(c.inicio, c.fin, c.zona)}</p>
                        <InsigniaEstado estado={c.estado} />
                      </div>
                      <div className="min-w-0 flex-1 text-sm">
                        <p className="break-words font-bold">{c.cliente} <span className="font-normal text-noche/50">{c.whatsapp ? enmascararTelefono(c.whatsapp) : "sin WhatsApp"}</span></p>
                        <p>{c.servicio} · {c.barbero} · {formatoSoles(c.precio)}</p>
                        <p className="text-xs text-noche/50">N.° {c.id} · {c.sede} · {c.origen === "local" ? "registrada en el local" : "web"}</p>
                      </div>
                      {(c.estado === "agendada" || c.estado === "confirmada") && (
                        <div className="flex flex-wrap gap-2">
                          {c.pasada ? (
                            <>
                              <form action={accionCita}>
                                <input type="hidden" name="citaId" value={c.id} />
                                <input type="hidden" name="regreso" value={regreso} />
                                <button name="accion" value="atendida" className={claseBoton}>Atendida</button>
                              </form>
                              <form action={accionCita}>
                                <input type="hidden" name="citaId" value={c.id} />
                                <input type="hidden" name="regreso" value={regreso} />
                                <button name="accion" value="no_asistio" className={claseBotonSec}>No asistió</button>
                              </form>
                            </>
                          ) : (
                            <Link href={`/admin/agenda/${c.id}`} className={claseBotonSec}>Mover</Link>
                          )}
                          <form action={accionCita}>
                            <input type="hidden" name="citaId" value={c.id} />
                            <input type="hidden" name="version" value={c.version} />
                            <input type="hidden" name="regreso" value={regreso} />
                            <button name="accion" value="cancelar" className={`${claseBotonSec} text-red-700`}>Cancelar</button>
                          </form>
                        </div>
                      )}
                    </Tarjeta>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      )}
    </>
  );
}
