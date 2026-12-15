"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { MapPin, MessageCircle } from "lucide-react";
import { api, ErrorApi, tomarTokenDeUrl } from "@/components/reserva/api";
import { PasoBarbero } from "@/components/reserva/PasoBarbero";
import { PasoServicio, type OfertaVista } from "@/components/reserva/PasoServicio";
import { PasoHora } from "@/components/reserva/PasoHora";
import { Resumen, type DatosResumen } from "@/components/reserva/Resumen";
import { Exito } from "@/components/reserva/Exito";
import { PantallaEnlace } from "@/components/reserva/Pantallas";
import { useCarga } from "@/components/reserva/useCarga";
import { Aviso, BarraInferior, BotonPrincipal, BotonReintentar, Cargando, Encabezado } from "@/components/reserva/ui";
import { aCentimos, formatoSoles } from "@/lib/formato";
import type { Catalogo, CitaResumen, EstadoMensajeria, EstadoSesion, Hueco, SedeCat } from "@/lib/tipos";

type Paso = 0 | 1 | 2 | 3 | 4;
type Propuesta = { tipo: "alternativa"; hueco: Hueco } | { tipo: "tarifa"; precio: string; duracion: number } | null;

const CLAVE_GUARDADO = "davila:reserva:v1";
interface Guardado {
  sedeId: string | null;
  barbero: string | null;
  servicioId: string | null;
  fecha: string | null;
  hueco: Hueco | null;
  paso: Paso;
  clave: string;
}

function leerGuardado(): Guardado | null {
  try {
    const t = sessionStorage.getItem(CLAVE_GUARDADO);
    return t ? (JSON.parse(t) as Guardado) : null;
  } catch {
    return null;
  }
}

const TITULOS: Record<Paso, string> = {
  0: "Elige tu sede",
  1: "Elige tu barbero",
  2: "Elige tu servicio",
  3: "¿Cuándo vienes?",
  4: "Revisa tu cita",
};

export function ReservaApp() {
  const reducir = useReducedMotion();
  const iniciado = useRef(false);
  const [fase, setFase] = useState<"iniciando" | "listo" | "enlace" | "exito" | "error">("iniciando");
  const [motivo, setMotivo] = useState<"vencida" | "usada" | "sin_sesion" | "invalido">("sin_sesion");
  const [errorGeneral, setErrorGeneral] = useState<string | null>(null);
  const [sesion, setSesion] = useState<EstadoSesion | null>(null);
  const [catalogo, setCatalogo] = useState<Catalogo | null>(null);

  const [paso, setPaso] = useState<Paso>(1);
  const [sedeId, setSedeId] = useState<string | null>(null);
  const [indice, setIndice] = useState(0);
  const [barbero, setBarbero] = useState<string | null>(null);
  const [servicioId, setServicioId] = useState<string | null>(null);
  const [semana, setSemana] = useState(0);
  const [fecha, setFecha] = useState<string | null>(null);
  const [hueco, setHueco] = useState<Hueco | null>(null);
  const [clave, setClave] = useState<string>("");
  const [avisoHora, setAvisoHora] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  const [errorEnvio, setErrorEnvio] = useState<string | null>(null);
  const [propuesta, setPropuesta] = useState<Propuesta>(null);
  const [cita, setCita] = useState<CitaResumen | null>(null);
  const [mensajeria, setMensajeria] = useState<EstadoMensajeria | null>(null);
  const [reenviando, setReenviando] = useState(false);
  const [recargaDias, setRecargaDias] = useState(0);
  const [recargaHuecos, setRecargaHuecos] = useState(0);

  const nuevaClave = () => setClave(crypto.randomUUID());

  // ─── Derivados ────────────────────────────────────────────────────────────
  const sedes = useMemo<SedeCat[]>(
    () => (catalogo ? catalogo.sedes.filter((s) => catalogo.barberos.some((b) => b.sedeId === s.id)) : []),
    [catalogo],
  );
  const sede = sedes.find((s) => s.id === sedeId) ?? null;
  const barberosSede = useMemo(() => (catalogo?.barberos ?? []).filter((b) => b.sedeId === sedeId), [catalogo, sedeId]);
  const cualquiera = barbero === "cualquiera";
  const barberoSel = barberosSede.find((b) => b.id === barbero) ?? null;

  const ofertas = useMemo<OfertaVista[]>(() => {
    const fuente = cualquiera ? barberosSede : barberoSel ? [barberoSel] : [];
    const mapa = new Map<string, OfertaVista>();
    for (const b of fuente) {
      for (const o of b.ofertas) {
        const v = mapa.get(o.servicioId);
        if (!v) {
          mapa.set(o.servicioId, {
            servicioId: o.servicioId,
            nombre: o.nombre,
            descripcion: o.descripcion,
            imagenUrl: o.imagenUrl,
            precioMin: o.precio,
            precioMax: o.precio,
            durMin: o.duracion,
            durMax: o.duracion,
          });
        } else {
          if (aCentimos(o.precio) < aCentimos(v.precioMin)) v.precioMin = o.precio;
          if (aCentimos(o.precio) > aCentimos(v.precioMax)) v.precioMax = o.precio;
          v.durMin = Math.min(v.durMin, o.duracion);
          v.durMax = Math.max(v.durMax, o.duracion);
        }
      }
    }
    return [...mapa.values()].sort((a, b) => Number(a.servicioId) - Number(b.servicioId));
  }, [cualquiera, barberosSede, barberoSel]);
  const ofertaSel = ofertas.find((o) => o.servicioId === servicioId) ?? null;

  // ─── Inicio: canje del token del fragmento y recuperación de la sesión ─────
  function restaurar(cat: Catalogo) {
    const g = leerGuardado();
    const conBarberos = cat.sedes.filter((s) => cat.barberos.some((b) => b.sedeId === s.id));
    const sedeOk = g?.sedeId && conBarberos.some((s) => s.id === g.sedeId) ? g.sedeId : conBarberos.length === 1 ? conBarberos[0]!.id : null;
    const enSede = cat.barberos.filter((b) => b.sedeId === sedeOk);
    const barberoOk = g?.barbero === "cualquiera" || enSede.some((b) => b.id === g?.barbero) ? (g?.barbero ?? null) : null;
    const ofrecido = (sid: string | null) =>
      !!sid && (barberoOk === "cualquiera" ? enSede : enSede.filter((b) => b.id === barberoOk)).some((b) => b.ofertas.some((o) => o.servicioId === sid));
    const servicioOk = barberoOk && ofrecido(g?.servicioId ?? null) ? g!.servicioId : null;
    let pasoOk: Paso = sedeOk ? 1 : 0;
    if (g && sedeOk) {
      const maximo: Paso = !barberoOk ? 1 : !servicioOk ? 2 : !g.hueco ? 3 : 4;
      pasoOk = Math.max(1, Math.min(g.paso, maximo)) as Paso;
    }
    setSedeId(sedeOk);
    setBarbero(barberoOk);
    const i = enSede.findIndex((b) => b.id === barberoOk);
    setIndice(i >= 0 ? i : 0);
    setServicioId(servicioOk);
    setFecha(servicioOk ? (g?.fecha ?? null) : null);
    setHueco(servicioOk ? (g?.hueco ?? null) : null); // se revalida al cargar las horas
    setClave(g?.clave ?? crypto.randomUUID());
    setPaso(pasoOk);
  }

  const iniciar = useCallback(async () => {
    setFase("iniciando");
    try {
      const token = tomarTokenDeUrl("/reservar");
      if (token) {
        try {
          await api.canjear(token);
        } catch (e) {
          if (e instanceof ErrorApi && e.estado === 410) {
            setMotivo(e.codigo === "sesion_vencida" ? "vencida" : "invalido");
            const s = await api.sesion().catch(() => null);
            setSesion(s);
            setFase("enlace");
            return;
          }
          throw e;
        }
      }
      const s = await api.sesion();
      setSesion(s);
      if (s.alcance === "gestion") {
        window.location.replace("/gestionar");
        return;
      }
      if (s.cita) {
        setCita(s.cita);
        setMensajeria(s.mensajeria ?? null);
        setFase("exito");
        return;
      }
      if (!s.valida) {
        setMotivo(s.motivo ?? "sin_sesion");
        setFase("enlace");
        return;
      }
      const cat = await api.catalogo();
      setCatalogo(cat);
      restaurar(cat);
      setFase("listo");
    } catch (e) {
      setErrorGeneral(e instanceof Error ? e.message : "No se pudo cargar la reserva.");
      setFase("error");
    }
  }, []);

  useEffect(() => {
    if (iniciado.current) return;
    iniciado.current = true;
    void iniciar();
  }, [iniciar]);

  // Guardar la selección para recuperarla al recargar.
  useEffect(() => {
    if (fase !== "listo") return;
    const g: Guardado = { sedeId, barbero, servicioId, fecha, hueco, paso, clave };
    sessionStorage.setItem(CLAVE_GUARDADO, JSON.stringify(g));
  }, [fase, sedeId, barbero, servicioId, fecha, hueco, paso, clave]);

  // ─── Días disponibles ─────────────────────────────────────────────────────
  const claveDias =
    fase === "listo" && paso >= 3 && sedeId && servicioId && barbero ? `${sedeId}|${servicioId}|${barbero}|${recargaDias}` : null;
  const dias =
    useCarga(
      claveDias,
      () => api.dias(sedeId!, servicioId!, barbero!).then((r) => r.dias),
      (lista) => {
        setFecha((actual) => {
          const ok = lista.find((d) => d.fecha === actual && d.estado === "disponible");
          const elegido = ok?.fecha ?? lista.find((d) => d.estado === "disponible")?.fecha ?? null;
          const i = lista.findIndex((d) => d.fecha === elegido);
          setSemana(i >= 0 ? Math.floor(i / 7) : 0);
          return elegido;
        });
      },
    ) ?? ({ estado: "cargando" } as const);

  // ─── Horas del día (revalida la hora elegida) ─────────────────────────────
  const claveHuecos =
    fase === "listo" && paso >= 3 && sedeId && servicioId && barbero && fecha
      ? `${sedeId}|${servicioId}|${barbero}|${fecha}|${recargaHuecos}`
      : null;
  const huecos = useCarga(
    claveHuecos,
    () => api.huecos(sedeId!, servicioId!, barbero!, fecha!).then((r) => r.huecos),
    (lista) => {
      setHueco((previo) => {
        if (!previo) return null;
        const mismo =
          lista.find((h) => h.libre && h.inicio === previo.inicio && h.barberoId === previo.barberoId) ??
          (barbero === "cualquiera" ? lista.find((h) => h.libre && h.inicio === previo.inicio) : undefined);
        if (!mismo) {
          setAvisoHora("La hora que habías elegido ya no está disponible. Elige otra.");
          setPaso((p) => (p === 4 ? 3 : p));
          return null;
        }
        if (mismo.precio !== previo.precio || mismo.barberoId !== previo.barberoId) setClave(crypto.randomUUID());
        return mismo;
      });
    },
  );

  // ─── Cambios con invalidación de selecciones dependientes ─────────────────
  function elegirSede(id: string) {
    if (id !== sedeId) {
      setBarbero(null);
      setServicioId(null);
      setFecha(null);
      setHueco(null);
      setIndice(0);
      nuevaClave();
    }
    setSedeId(id);
  }
  function elegirBarbero(id: string) {
    if (id !== barbero) {
      const fuente = id === "cualquiera" ? barberosSede : barberosSede.filter((b) => b.id === id);
      if (servicioId && !fuente.some((b) => b.ofertas.some((o) => o.servicioId === servicioId))) setServicioId(null);
      setHueco(null);
      nuevaClave();
    }
    setBarbero(id);
    setPaso(2);
  }
  function elegirServicio(id: string) {
    if (id !== servicioId) {
      setHueco(null);
      nuevaClave();
    }
    setServicioId(id);
  }
  function elegirFecha(f: string) {
    if (f !== fecha) setHueco(null);
    setFecha(f);
    setAvisoHora(null);
    const lista = dias.estado === "listo" ? dias.datos : [];
    const i = lista.findIndex((d) => d.fecha === f);
    if (i >= 0) setSemana(Math.floor(i / 7));
  }
  function elegirHueco(h: Hueco) {
    setHueco(h);
    setAvisoHora(null);
    nuevaClave();
  }
  function irA(p: Paso) {
    setErrorEnvio(null);
    setPropuesta(null);
    setPaso(p);
    window.scrollTo({ top: 0, behavior: reducir ? "auto" : "smooth" });
  }
  function atras() {
    if (paso === 1 && sedes.length > 1) irA(0);
    else if (paso > 1) irA((paso - 1) as Paso);
  }

  // ─── Guardar la reserva ───────────────────────────────────────────────────
  async function agendar() {
    if (!hueco || !servicioId || !sedeId || enviando) return;
    setEnviando(true);
    setErrorEnvio(null);
    setPropuesta(null);
    try {
      const r = await api.reservar({
        clave,
        sedeId,
        barberoId: hueco.barberoId,
        servicioId,
        horarioId: hueco.horarioId,
        inicio: hueco.inicio,
        precioEsperado: hueco.precio,
        duracionEsperada: hueco.duracion,
        cualquiera,
      });
      sessionStorage.removeItem(CLAVE_GUARDADO);
      setCita(r.cita);
      setMensajeria(r.mensajeria);
      setFase("exito");
      window.scrollTo({ top: 0 });
    } catch (e) {
      const err = e instanceof ErrorApi ? e : new ErrorApi(0, "red", "No se pudo guardar.");
      switch (err.codigo) {
        case "red":
        case "interno":
          // Misma clave: el reintento devuelve la misma cita si ya se había guardado.
          setErrorEnvio(`${err.message} Puedes tocar «Agendar mi cita» otra vez: no se duplicará.`);
          break;
        case "hora_ocupada":
        case "hora_invalida":
          nuevaClave();
          if (err.extra.alternativa) {
            setPropuesta({ tipo: "alternativa", hueco: err.extra.alternativa as Hueco });
          } else {
            setHueco(null);
            setAvisoHora(err.message);
            setRecargaDias((n) => n + 1);
            setRecargaHuecos((n) => n + 1);
            irA(3);
          }
          break;
        case "tarifa_cambiada":
          nuevaClave();
          setPropuesta({ tipo: "tarifa", precio: String(err.extra.precio), duracion: Number(err.extra.duracion) });
          break;
        case "oferta_inactiva":
          nuevaClave();
          setHueco(null);
          setCatalogo(await api.catalogo().catch(() => catalogo));
          setErrorEnvio(err.message);
          irA(2);
          break;
        case "ya_reservado":
          if (err.extra.cita) {
            setCita(err.extra.cita as CitaResumen);
            setFase("exito");
          } else setErrorEnvio(err.message);
          break;
        case "sesion_vencida":
        case "enlace_invalido":
          setMotivo(err.codigo === "sesion_vencida" ? "vencida" : "usada");
          setFase("enlace");
          break;
        default:
          setErrorEnvio(err.message);
      }
    } finally {
      setEnviando(false);
    }
  }

  function aceptarPropuesta() {
    if (!propuesta || !hueco) return;
    if (propuesta.tipo === "alternativa") {
      setHueco(propuesta.hueco);
    } else if (propuesta.duracion === hueco.duracion) {
      setHueco({ ...hueco, precio: propuesta.precio });
    } else {
      setHueco(null);
      setAvisoHora("La duración del servicio cambió. Elige de nuevo la hora.");
      setRecargaHuecos((n) => n + 1);
      irA(3);
    }
    nuevaClave();
    setPropuesta(null);
  }

  // Tras reservar: refrescar el estado (confirmación por WhatsApp) mientras la página está visible.
  useEffect(() => {
    if (fase !== "exito" || !cita || cita.estado !== "agendada") return;
    let vueltas = 0;
    const t = setInterval(async () => {
      if (document.visibilityState !== "visible") return;
      if (++vueltas > 40) return clearInterval(t);
      const s = await api.sesion().catch(() => null);
      if (s?.cita) {
        setCita(s.cita);
        setMensajeria(s.mensajeria ?? null);
      }
    }, 6000);
    return () => clearInterval(t);
  }, [fase, cita]);

  async function reenviar() {
    setReenviando(true);
    try {
      setMensajeria((await api.reenviar()).mensajeria);
    } catch (e) {
      setErrorEnvio(e instanceof Error ? e.message : "No se pudo reintentar.");
    } finally {
      setReenviando(false);
    }
  }

  // ─── Vistas ───────────────────────────────────────────────────────────────
  if (fase === "iniciando") {
    return (
      <>
        <Encabezado paso={null} titulo="Preparando tu reserva" />
        <Cargando texto="Abriendo tu enlace…" />
      </>
    );
  }
  if (fase === "error") {
    return (
      <>
        <Encabezado paso={null} titulo="Reserva" />
        <div className="mx-auto max-w-xl p-4">
          <Aviso accion={<BotonReintentar onClick={() => void iniciar()} />}>{errorGeneral}</Aviso>
        </div>
      </>
    );
  }
  if (fase === "enlace") return <PantallaEnlace motivo={motivo} volverUrl={sesion?.volverUrl ?? null} />;
  if (fase === "exito" && cita) {
    return (
      <>
        <Encabezado paso={null} titulo="Cita agendada" />
        <Exito cita={cita} mensajeria={mensajeria} volverUrl={sesion?.volverUrl ?? null} onReenviar={reenviar} reenviando={reenviando} />
        {errorEnvio && <div className="mx-auto max-w-xl px-4 pb-8"><Aviso>{errorEnvio}</Aviso></div>}
      </>
    );
  }

  const datosResumen: DatosResumen = {
    inicio: hueco?.inicio ?? null,
    fin: hueco?.fin ?? null,
    zona: sede?.zona ?? "America/Lima",
    cliente: sesion?.cliente?.nombre ?? "",
    barbero: cualquiera ? (hueco?.barberoNombre ? `${hueco.barberoNombre} (asignado)` : "Cualquier barbero") : (barberoSel?.nombre ?? null),
    servicio: ofertaSel?.nombre ?? null,
    duracion: hueco?.duracion ?? (ofertaSel && ofertaSel.durMin === ofertaSel.durMax ? ofertaSel.durMin : null),
    precio: hueco?.precio ?? (ofertaSel && ofertaSel.precioMin === ofertaSel.precioMax ? ofertaSel.precioMin : null),
    sede: sede?.nombre ?? "",
    direccion: sede?.direccion ?? "",
  };

  const actual = barberosSede[indice];
  const boton = (() => {
    switch (paso) {
      case 0:
        return { texto: "Continuar", ok: !!sedeId, accion: () => irA(1) };
      case 1:
        return { texto: actual ? `Elegir a ${actual.nombre}` : "Continuar", ok: !!actual, accion: () => actual && elegirBarbero(actual.id) };
      case 2: {
        const precio = ofertaSel
          ? ofertaSel.precioMin === ofertaSel.precioMax
            ? formatoSoles(ofertaSel.precioMin)
            : `desde ${formatoSoles(ofertaSel.precioMin)}`
          : null;
        return { texto: precio ? `Continuar · ${precio}` : "Elige un servicio", ok: !!ofertaSel, accion: () => irA(3) };
      }
      case 3:
        return { texto: hueco ? "Revisar mi cita" : "Elige una hora", ok: !!hueco, accion: () => irA(4) };
      case 4:
        return { texto: enviando ? "Agendando…" : "Agendar mi cita", ok: !!hueco && !propuesta, accion: () => void agendar() };
    }
  })();

  const bloquePropuesta = propuesta && (
    <Aviso
      tono="info"
      accion={
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={aceptarPropuesta} className="min-h-11 rounded-lg bg-noche px-4 font-semibold text-marfil">
            Aceptar cambio
          </button>
          <button
            type="button"
            onClick={() => {
              setPropuesta(null);
              setHueco(null);
              setRecargaHuecos((n) => n + 1);
              irA(3);
            }}
            className="min-h-11 rounded-lg px-4 font-semibold ring-1 ring-noche/20"
          >
            Elegir otra hora
          </button>
        </div>
      }
    >
      {propuesta.tipo === "alternativa" ? (
        <>
          Esa hora se ocupó con el barbero asignado, pero <strong>{propuesta.hueco.barberoNombre}</strong> está libre a la misma hora por{" "}
          <strong>{formatoSoles(propuesta.hueco.precio!)}</strong>. ¿Aceptas el cambio?
        </>
      ) : (
        <>
          La tarifa cambió: ahora es <strong>{formatoSoles(propuesta.precio)}</strong>
          {hueco?.precio ? ` (antes ${formatoSoles(hueco.precio)})` : ""}. ¿Aceptas el nuevo importe?
        </>
      )}
    </Aviso>
  );

  const contenido = (() => {
    if (paso === 0 || !sede) {
      return sedes.length === 0 ? (
        <Aviso tono="info">
          Todavía no hay barberos disponibles. {sesion?.volverUrl && <a className="font-bold underline" href={sesion.volverUrl}>Escríbenos por WhatsApp</a>}
        </Aviso>
      ) : (
        <ul className="flex flex-col gap-3">
          {sedes.map((s) => (
            <li key={s.id}>
              <button
                type="button"
                aria-pressed={s.id === sedeId}
                onClick={() => elegirSede(s.id)}
                className={`flex w-full items-start gap-3 rounded-2xl bg-white p-4 text-left ring-2 ${s.id === sedeId ? "ring-naranja" : "ring-transparent"}`}
              >
                <MapPin className="mt-1 shrink-0 text-naranja" aria-hidden />
                <span>
                  <span className="block font-bold">{s.nombre}</span>
                  <span className="block text-sm text-noche/70">{s.direccion}</span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      );
    }
    if (paso === 1) {
      if (barberosSede.length === 0) {
        return (
          <Aviso tono="info" accion={sedes.length > 1 ? <BotonReintentar texto="Cambiar de sede" onClick={() => irA(0)} /> : undefined}>
            No hay barberos disponibles en esta sede.
          </Aviso>
        );
      }
      return (
        <PasoBarbero
          barberos={barberosSede}
          indice={Math.min(indice, barberosSede.length - 1)}
          onIndice={setIndice}
          seleccion={barbero}
          onCualquiera={() => elegirBarbero("cualquiera")}
          ayudaUrl={sesion?.volverUrl ?? null}
        />
      );
    }
    if (paso === 2) {
      return (
        <div className="flex flex-col gap-3">
          {errorEnvio && <Aviso>{errorEnvio}</Aviso>}
          <PasoServicio
            barbero={{ nombre: barberoSel?.nombre ?? "", fotoUrl: barberoSel?.fotoUrl ?? null, cualquiera }}
            ofertas={ofertas}
            seleccion={servicioId}
            onElegir={elegirServicio}
            onCambiarBarbero={() => irA(1)}
          />
        </div>
      );
    }
    if (paso === 3) {
      return (
        <PasoHora
          zona={sede.zona}
          dias={dias}
          semana={semana}
          onSemana={setSemana}
          fecha={fecha}
          onFecha={elegirFecha}
          huecos={huecos}
          hueco={hueco}
          onHueco={elegirHueco}
          cualquiera={cualquiera}
          onReintentarDias={() => setRecargaDias((n) => n + 1)}
          onReintentarHuecos={() => setRecargaHuecos((n) => n + 1)}
          aviso={avisoHora ? <Aviso tono="info">{avisoHora}</Aviso> : undefined}
        />
      );
    }
    return (
      <div className="flex flex-col gap-4">
        <Resumen datos={datosResumen} onCambiar={(p) => irA(p)} />
        {bloquePropuesta}
        {errorEnvio && <Aviso>{errorEnvio}</Aviso>}
        <p className="text-sm text-noche/60">Al agendar, te pediremos confirmar tu asistencia por WhatsApp.</p>
      </div>
    );
  })();

  const avisoBarra = paso === 4 && (propuesta || errorEnvio) ? <p className="text-center text-sm font-semibold text-red-800" role="alert">{propuesta ? "Revisa el cambio propuesto arriba." : "No se pudo agendar. Revisa el mensaje arriba."}</p> : undefined;

  return (
    <div className="min-h-dvh">
      <Encabezado paso={paso === 0 ? null : paso} titulo={TITULOS[paso]} onAtras={paso > 1 || (paso === 1 && sedes.length > 1) ? atras : undefined} />
      <div className="mx-auto max-w-6xl gap-8 px-4 pb-44 pt-5 lg:grid lg:grid-cols-[minmax(0,1fr)_380px] lg:pb-16">
        <AnimatePresence mode="wait" initial={false}>
          <motion.section
            key={paso}
            aria-live="polite"
            initial={reducir ? { opacity: 0 } : { opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={reducir ? { opacity: 0 } : { opacity: 0, y: -12 }}
            transition={{ duration: reducir ? 0 : 0.18 }}
          >
            {contenido}
          </motion.section>
        </AnimatePresence>
        <aside className="hidden lg:block" aria-label="Resumen de tu cita">
          <div className="sticky top-28 flex flex-col gap-4">
            <p className="titular text-3xl">Tu cita</p>
            <Resumen datos={datosResumen} compacto />
            {avisoBarra}
            <BotonPrincipal onClick={boton.accion} disabled={!boton.ok} cargando={paso === 4 && enviando}>
              {boton.texto}
            </BotonPrincipal>
            {sesion?.volverUrl && (
              <a href={sesion.volverUrl} className="inline-flex min-h-11 items-center justify-center gap-2 text-sm font-semibold text-noche/60 hover:text-noche">
                <MessageCircle size={16} aria-hidden /> Ayuda por WhatsApp
              </a>
            )}
          </div>
        </aside>
      </div>
      <BarraInferior aviso={avisoBarra}>
        <BotonPrincipal onClick={boton.accion} disabled={!boton.ok} cargando={paso === 4 && enviando}>
          {boton.texto}
        </BotonPrincipal>
      </BarraInferior>
    </div>
  );
}
