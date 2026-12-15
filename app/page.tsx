import { connection } from "next/server";
import Link from "next/link";
import { CalendarCheck, Clock, MapPin, MessageCircle, Phone, Scissors, Sparkles } from "lucide-react";
import { Logo } from "@/components/marca/Logo";
import { Retrato } from "@/components/reserva/Retrato";
import { MARCA } from "@/lib/config/marca";
import { enlaceWhatsApp, rangoDuracion, rangoSoles } from "@/lib/formato";
import { estadoWhatsApp, numeroNegocio } from "@/lib/env";
import { obtenerCatalogo } from "@/lib/server/catalogo";
import type { Catalogo } from "@/lib/tipos";

export default async function Portada() {
  await connection(); // datos en tiempo de solicitud, nunca durante el build
  let catalogo: Catalogo | null = null;
  try {
    catalogo = await obtenerCatalogo();
  } catch {
    catalogo = null;
  }
  const { modo } = estadoWhatsApp();
  const numero = numeroNegocio();
  const telefonoSede = catalogo?.sedes.find((s) => s.telefono)?.telefono ?? null;
  const cta =
    modo === "simulator"
      ? { href: "/demo/chat", texto: "Reservar por WhatsApp (simulador)", externo: false }
      : modo === "cloud" && numero
        ? { href: enlaceWhatsApp(numero), texto: "Reservar por WhatsApp", externo: true }
        : telefonoSede
          ? { href: `tel:${telefonoSede}`, texto: "Llámanos para reservar", externo: true }
          : null;

  // Oferta conjunta por servicio (rango de precio y duración entre barberos).
  const servicios = new Map<string, { nombre: string; descripcion: string | null; imagenUrl: string | null; precios: string[]; duraciones: number[] }>();
  for (const b of catalogo?.barberos ?? []) {
    for (const o of b.ofertas) {
      const s = servicios.get(o.servicioId) ?? { nombre: o.nombre, descripcion: o.descripcion, imagenUrl: o.imagenUrl, precios: [], duraciones: [] };
      s.precios.push(o.precio);
      s.duraciones.push(o.duracion);
      servicios.set(o.servicioId, s);
    }
  }
  const orden = (a: string, b: string) => Number(a) - Number(b);
  const configurado = !!catalogo && catalogo.sedes.length > 0 && catalogo.barberos.length > 0;

  return (
    <main>
      <header className="bg-noche text-marfil">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-5 py-4">
          <Logo claro />
          <nav aria-label="Secciones" className="hidden gap-6 text-sm font-semibold text-marfil/80 sm:flex">
            <a href="#servicios" className="hover:text-naranja">Servicios</a>
            <a href="#equipo" className="hover:text-naranja">Equipo</a>
            <a href="#ubicacion" className="hover:text-naranja">Ubicación</a>
          </nav>
        </div>
        <div className="relative overflow-hidden">
          <div className="rayas absolute inset-0 opacity-60" aria-hidden />
          <div className="relative mx-auto grid max-w-6xl gap-10 px-5 pb-16 pt-8 md:grid-cols-[1.2fr_1fr] md:pb-24 md:pt-14">
            <div>
              <p className="mb-4 inline-flex items-center gap-2 rounded-full bg-naranja/15 px-3 py-1 text-sm font-semibold text-naranja-suave">
                <Sparkles size={16} aria-hidden /> {MARCA.etiqueta}
              </p>
              <h1 className="titular text-6xl sm:text-7xl lg:text-8xl">
                {MARCA.titular.normal} <span className="text-naranja">{MARCA.titular.destacado}</span>
              </h1>
              <p className="mt-5 max-w-md text-lg text-marfil/80">{MARCA.lema}</p>
              <div className="mt-8 flex flex-wrap items-center gap-4">
                {cta ? (
                  cta.externo ? (
                    <a href={cta.href} className="inline-flex min-h-12 items-center gap-2 rounded-xl bg-naranja px-6 text-base font-bold text-noche shadow-lg shadow-naranja/20 hover:brightness-105">
                      <MessageCircle size={20} aria-hidden /> {cta.texto}
                    </a>
                  ) : (
                    <Link href={cta.href} className="inline-flex min-h-12 items-center gap-2 rounded-xl bg-naranja px-6 text-base font-bold text-noche shadow-lg shadow-naranja/20 hover:brightness-105">
                      <MessageCircle size={20} aria-hidden /> {cta.texto}
                    </Link>
                  )
                ) : (
                  <p className="rounded-xl border border-marfil/20 px-4 py-3 text-sm text-marfil/80">
                    Las reservas por WhatsApp estarán disponibles pronto.
                  </p>
                )}
                <span className="text-sm text-marfil/60">Sin contraseñas · {MARCA.pagoEnLocal}</span>
              </div>
            </div>
            <ol className="grid gap-3 self-end text-sm" aria-label="Cómo reservar">
              {[
                { i: MessageCircle, t: "Escríbenos por WhatsApp", d: "Te enviamos un enlace personal." },
                { i: Scissors, t: "Elige barbero, servicio y hora", d: "Desde tu celular, en 4 pasos." },
                { i: CalendarCheck, t: "Confirma en el chat", d: "Recibes tu tarjeta con los datos." },
              ].map(({ i: Icono, t, d }, n) => (
                <li key={t} className="flex items-center gap-4 rounded-2xl bg-noche-2/80 p-4 ring-1 ring-marfil/10">
                  <span className="titular grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-naranja text-2xl text-noche">{n + 1}</span>
                  <div>
                    <p className="flex items-center gap-2 font-semibold"><Icono size={16} aria-hidden className="text-naranja" /> {t}</p>
                    <p className="text-marfil/70">{d}</p>
                  </div>
                </li>
              ))}
            </ol>
          </div>
        </div>
      </header>

      {!configurado && (
        <section className="mx-auto max-w-6xl px-5 py-10">
          <div className="rounded-2xl border-2 border-dashed border-noche/20 p-6 text-center">
            <p className="titular text-3xl">Catálogo pendiente de configuración</p>
            <p className="mt-2 text-noche/70">El dueño aún no cargó sedes, barberos o servicios.</p>
          </div>
        </section>
      )}

      {servicios.size > 0 && (
        <section id="servicios" className="mx-auto max-w-6xl px-5 py-14">
          <h2 className="titular text-5xl">Servicios</h2>
          <ul className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {[...servicios.entries()].sort(([a], [b]) => orden(a, b)).map(([id, s]) => {
              const precios = [...s.precios].sort((a, b) => Number(a) - Number(b));
              return (
                <li key={id} className="overflow-hidden rounded-2xl bg-white shadow-sm ring-1 ring-noche/5">
                  <div className="aspect-[4/3] bg-noche">
                    {s.imagenUrl ? (
                      <img src={s.imagenUrl} alt={`Ejemplo de ${s.nombre}`} className="h-full w-full object-cover" loading="lazy" />
                    ) : (
                      <div className="rayas grid h-full place-items-center bg-noche-2"><Scissors className="text-naranja" size={44} aria-hidden /></div>
                    )}
                  </div>
                  <div className="p-4">
                    <h3 className="text-lg font-bold">{s.nombre}</h3>
                    {s.descripcion && <p className="mt-1 text-sm text-noche/70">{s.descripcion}</p>}
                    <p className="mt-3 flex items-center justify-between text-sm">
                      <span className="titular text-2xl text-naranja">{rangoSoles(precios[0]!, precios[precios.length - 1]!)}</span>
                      <span className="inline-flex items-center gap-1 text-noche/60"><Clock size={14} aria-hidden /> {rangoDuracion(Math.min(...s.duraciones), Math.max(...s.duraciones))}</span>
                    </p>
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {(catalogo?.barberos.length ?? 0) > 0 && (
        <section id="equipo" className="bg-noche py-14 text-marfil">
          <div className="mx-auto max-w-6xl px-5">
            <h2 className="titular text-5xl">El equipo</h2>
            <ul className="mt-6 grid grid-cols-2 gap-4 md:grid-cols-3 lg:grid-cols-4">
              {catalogo!.barberos.map((b) => (
                <li key={b.id} className="overflow-hidden rounded-2xl bg-gradient-to-b from-naranja to-noche-2">
                  <div className="aspect-[3/4]"><Retrato nombre={b.nombre} fotoUrl={b.fotoUrl} className="bg-transparent" /></div>
                  <div className="p-4">
                    <p className="titular break-words text-3xl">{b.nombre}</p>
                    {b.especialidad && <p className="text-sm text-marfil/70">{b.especialidad}</p>}
                  </div>
                </li>
              ))}
            </ul>
          </div>
        </section>
      )}

      {(catalogo?.sedes.length ?? 0) > 0 && (
        <section id="ubicacion" className="mx-auto max-w-6xl px-5 py-14">
          <h2 className="titular text-5xl">Ubicación</h2>
          <ul className="mt-6 grid gap-4 md:grid-cols-2">
            {catalogo!.sedes.map((s) => (
              <li key={s.id} className="rounded-2xl bg-white p-5 shadow-sm ring-1 ring-noche/5">
                <p className="text-lg font-bold">{s.nombre}</p>
                <p className="mt-2 flex items-start gap-2 text-noche/80"><MapPin size={18} className="mt-0.5 shrink-0 text-naranja" aria-hidden /> {s.direccion}</p>
                <div className="mt-4 flex flex-wrap gap-3">
                  {s.mapaUrl && (
                    <a href={s.mapaUrl} className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-noche/15 px-4 font-semibold hover:border-naranja" rel="noopener noreferrer" target="_blank">
                      <MapPin size={16} aria-hidden /> Ver mapa
                    </a>
                  )}
                  {s.telefono && (
                    <a href={`tel:${s.telefono}`} className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-noche/15 px-4 font-semibold hover:border-naranja">
                      <Phone size={16} aria-hidden /> {s.telefono}
                    </a>
                  )}
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}

      <footer className="border-t border-noche/10">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-5 py-6 text-sm text-noche/60">
          <span>© {MARCA.nombre}. {MARCA.pagoEnLocal}</span>
          <Link href="/admin/login" className="inline-flex min-h-11 items-center hover:text-noche">Acceso del personal</Link>
        </div>
      </footer>
    </main>
  );
}
