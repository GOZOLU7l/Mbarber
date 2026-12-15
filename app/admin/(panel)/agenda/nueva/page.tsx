import { connection } from "next/server";
import { Campo, Flash, Tarjeta, Titulo, claseBoton, claseBotonNaranja, claseInput, flashDe } from "@/components/admin/ui";
import { SelectorHoras } from "@/components/admin/SelectorHoras";
import { requerirActorPagina } from "@/lib/server/personal";
import { buscarClientes, opcionesFiltros } from "@/lib/server/admin";
import { obtenerCatalogo } from "@/lib/server/catalogo";
import { huecosDelDia } from "@/lib/server/disponibilidad";
import { enmascararTelefono, fechaEnZona, formatoSoles } from "@/lib/formato";
import { crearCitaDesdePanel } from "@/app/admin/acciones";

const v = (x: unknown) => (typeof x === "string" && /^\d{1,18}$/.test(x) ? x : "");

export default async function NuevaCita({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await connection();
  const actor = await requerirActorPagina();
  const sp = await searchParams;
  const catalogo = await obtenerCatalogo();
  const opciones = await opcionesFiltros(actor);
  const sedeId = v(sp.sede) || catalogo.sedes[0]?.id || "";
  const sede = catalogo.sedes.find((s) => s.id === sedeId);
  const barberos = catalogo.barberos.filter((b) => b.sedeId === sedeId && (actor.rol === "admin" || b.id === actor.barberoId));
  const barberoId = barberos.some((b) => b.id === v(sp.barbero)) ? v(sp.barbero) : (barberos[0]?.id ?? "");
  const barbero = barberos.find((b) => b.id === barberoId);
  const servicioId = barbero?.ofertas.some((o) => o.servicioId === v(sp.servicio)) ? v(sp.servicio) : (barbero?.ofertas[0]?.servicioId ?? "");
  const fecha = typeof sp.fecha === "string" && /^\d{4}-\d{2}-\d{2}$/.test(sp.fecha) ? sp.fecha : fechaEnZona(new Date(), sede?.zona);
  const q = typeof sp.q === "string" ? sp.q : "";
  const huecos = sede && barberoId && servicioId ? await huecosDelDia({ sedeId, servicioId, barberoId }, fecha) : [];
  const clientes = q ? await buscarClientes(actor, q) : [];
  void opciones;

  return (
    <>
      <Flash {...flashDe(sp)} />
      <Titulo>Cita en el local</Titulo>
      <p className="mb-4 max-w-2xl text-sm text-noche/70">
        Usa las mismas reglas de disponibilidad que la web. Un cliente nuevo registrado aquí no tiene WhatsApp verificado: el teléfono que
        dicte se guarda solo como contacto y no recibe mensajes automáticos.
      </p>
      <Tarjeta className="mb-4">
        <form method="get" className="grid gap-3 md:grid-cols-5">
          <Campo etiqueta="Sede">
            <select name="sede" defaultValue={sedeId} className={claseInput}>
              {catalogo.sedes.map((s) => <option key={s.id} value={s.id}>{s.nombre}</option>)}
            </select>
          </Campo>
          <Campo etiqueta="Barbero">
            <select name="barbero" defaultValue={barberoId} className={claseInput}>
              {barberos.map((b) => <option key={b.id} value={b.id}>{b.nombre}</option>)}
            </select>
          </Campo>
          <Campo etiqueta="Servicio">
            <select name="servicio" defaultValue={servicioId} className={claseInput}>
              {barbero?.ofertas.map((o) => <option key={o.servicioId} value={o.servicioId}>{o.nombre} · {formatoSoles(o.precio)}</option>)}
            </select>
          </Campo>
          <Campo etiqueta="Fecha">
            <input type="date" name="fecha" defaultValue={fecha} className={claseInput} />
          </Campo>
          <div className="flex items-end"><button className={`${claseBoton} w-full`}>Ver horas</button></div>
        </form>
      </Tarjeta>

      {sede && barberoId && servicioId && (
        <Tarjeta>
          <form method="get" className="mb-4 flex gap-2">
            {(["sede", "barbero", "servicio", "fecha"] as const).map((k) => (
              <input key={k} type="hidden" name={k} value={{ sede: sedeId, barbero: barberoId, servicio: servicioId, fecha }[k]} />
            ))}
            <input name="q" defaultValue={q} placeholder="Buscar cliente existente por nombre o teléfono" className={claseInput} />
            <button className={claseBoton}>Buscar</button>
          </form>
          <form action={crearCitaDesdePanel} className="flex flex-col gap-4">
            <input type="hidden" name="sedeId" value={sedeId} />
            <input type="hidden" name="barberoId" value={barberoId} />
            <input type="hidden" name="servicioId" value={servicioId} />
            <input type="hidden" name="fecha" value={fecha} />
            <SelectorHoras huecos={huecos} zona={sede.zona} />
            <fieldset className="flex flex-col gap-2">
              <legend className="mb-1 text-sm font-semibold">Cliente</legend>
              {clientes.map((c) => (
                <label key={c.id} className="flex min-h-11 items-center gap-2 text-sm">
                  <input type="radio" name="clienteId" value={c.id} /> {c.nombre} · {c.whatsapp ? `WhatsApp ${enmascararTelefono(c.whatsapp)}` : "sin WhatsApp"}
                </label>
              ))}
              <label className="flex min-h-11 items-center gap-2 text-sm">
                <input type="radio" name="clienteId" value="nuevo" defaultChecked /> Cliente nuevo
              </label>
              <div className="grid gap-3 md:grid-cols-2">
                <Campo etiqueta="Nombre del cliente nuevo"><input name="nombre" maxLength={60} className={claseInput} /></Campo>
                <Campo etiqueta="Teléfono de contacto (opcional)" ayuda="No habilita mensajes de WhatsApp.">
                  <input name="telefono" inputMode="tel" maxLength={20} className={claseInput} />
                </Campo>
              </div>
            </fieldset>
            <button type="submit" className={`${claseBotonNaranja} self-start`}>Crear cita</button>
          </form>
        </Tarjeta>
      )}
    </>
  );
}
