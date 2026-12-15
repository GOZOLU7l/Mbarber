"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { CalendarClock, XCircle } from "lucide-react";
import { api, ErrorApi, tomarTokenDeUrl } from "@/components/reserva/api";
import { PasoHora } from "@/components/reserva/PasoHora";
import { Resumen } from "@/components/reserva/Resumen";
import { Exito } from "@/components/reserva/Exito";
import { PantallaEnlace } from "@/components/reserva/Pantallas";
import { useCarga } from "@/components/reserva/useCarga";
import { Aviso, BotonPrincipal, BotonReintentar, Cargando, Encabezado } from "@/components/reserva/ui";
import { capitalizar, fechaLarga, formatoSoles, rangoHoras } from "@/lib/formato";
import type { CitaResumen, EstadoMensajeria, EstadoSesion, Hueco } from "@/lib/tipos";


/** Enlace temporal restringido a UNA cita: cancelar o cambiar la hora, con revisión y confirmación. */
export function GestionApp() {
  const iniciado = useRef(false);
  const [fase, setFase] = useState<"iniciando" | "menu" | "cancelar" | "mover" | "revisar" | "hecho" | "enlace" | "error">("iniciando");
  const [motivo, setMotivo] = useState<"vencida" | "usada" | "sin_sesion" | "invalido">("sin_sesion");
  const [sesion, setSesion] = useState<EstadoSesion | null>(null);
  const [cita, setCita] = useState<CitaResumen | null>(null);
  const [mensajeria, setMensajeria] = useState<EstadoMensajeria | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  const [semana, setSemana] = useState(0);
  const [fecha, setFecha] = useState<string | null>(null);
  const [hueco, setHueco] = useState<Hueco | null>(null);
  const [tarifaNueva, setTarifaNueva] = useState<string | null>(null);
  const [recarga, setRecarga] = useState(0);

  const iniciar = useCallback(async () => {
    try {
      const token = tomarTokenDeUrl("/gestionar");
      if (token) {
        try {
          await api.canjear(token);
        } catch (e) {
          if (e instanceof ErrorApi && e.estado === 410) {
            setMotivo(e.codigo === "sesion_vencida" ? "vencida" : "invalido");
            setFase("enlace");
            return;
          }
          throw e;
        }
      }
      const s = await api.sesion();
      setSesion(s);
      if (s.alcance === "reserva") {
        window.location.replace("/reservar");
        return;
      }
      if (!s.cita || !s.valida) {
        if (s.cita) {
          setCita(s.cita);
          setMensajeria(s.mensajeria ?? null);
          setFase("hecho");
          return;
        }
        setMotivo(s.motivo ?? "sin_sesion");
        setFase("enlace");
        return;
      }
      setCita(s.cita);
      setFase("menu");
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo cargar.");
      setFase("error");
    }
  }, []);

  useEffect(() => {
    if (iniciado.current) return;
    iniciado.current = true;
    void iniciar();
  }, [iniciar]);

  const dias =
    useCarga(
      fase === "mover" && cita ? `${cita.id}|${recarga}` : null,
      () => api.dias(cita!.sede.id, cita!.servicio.id, cita!.barbero.id).then((r) => r.dias),
      (lista) => {
        const primero = lista.find((d) => d.estado === "disponible")?.fecha ?? null;
        setFecha((f) => f ?? primero);
      },
    ) ?? ({ estado: "cargando" } as const);

  const huecos = useCarga(fase === "mover" && cita && fecha ? `${cita.id}|${fecha}|${recarga}` : null, () =>
    api.huecos(cita!.sede.id, cita!.servicio.id, cita!.barbero.id, fecha!).then((r) => r.huecos),
  );

  async function ejecutar(datos: Record<string, unknown>) {
    setEnviando(true);
    setError(null);
    try {
      const r = await api.gestionar(datos);
      setCita(r.cita);
      setMensajeria(r.mensajeria);
      setFase("hecho");
    } catch (e) {
      const err = e instanceof ErrorApi ? e : null;
      if (err?.codigo === "tarifa_cambiada") {
        setTarifaNueva(String(err.extra.precio));
      } else if (err?.codigo === "hora_ocupada" || err?.codigo === "hora_invalida") {
        setError(err.message);
        setHueco(null);
        setRecarga((n) => n + 1);
        setFase("mover");
      } else if (err?.codigo === "sesion_vencida" || err?.codigo === "enlace_invalido") {
        setMotivo("vencida");
        setFase("enlace");
      } else {
        setError(e instanceof Error ? e.message : "No se pudo completar.");
      }
    } finally {
      setEnviando(false);
    }
  }

  if (fase === "iniciando") return <Cargando texto="Abriendo tu cita…" />;
  if (fase === "enlace") return <PantallaEnlace motivo={motivo} volverUrl={sesion?.volverUrl ?? null} />;
  if (fase === "error" || !cita) {
    return (
      <div className="mx-auto max-w-xl p-4">
        <Aviso accion={<BotonReintentar onClick={() => void iniciar()} />}>{error ?? "No se pudo cargar."}</Aviso>
      </div>
    );
  }
  if (fase === "hecho") {
    return (
      <>
        <Encabezado paso={null} titulo="Tu cita" />
        <Exito
          cita={cita}
          mensajeria={mensajeria}
          volverUrl={sesion?.volverUrl ?? null}
          onReenviar={async () => setMensajeria((await api.reenviar()).mensajeria)}
          reenviando={false}
          titulo={cita.estado === "cancelada" ? "Tu cita fue cancelada" : `Listo, ${cita.cliente.nombre.split(" ")[0]}. Tu cita cambió`}
        />
      </>
    );
  }

  const datosCita = {
    inicio: cita.inicio,
    fin: cita.fin,
    zona: cita.sede.zona,
    cliente: cita.cliente.nombre,
    barbero: cita.barbero.nombre,
    servicio: cita.servicio.nombre,
    duracion: cita.duracion,
    precio: cita.precio,
    sede: cita.sede.nombre,
    direccion: cita.sede.direccion,
  };

  return (
    <div className="min-h-dvh pb-16">
      <Encabezado
        paso={null}
        titulo={fase === "cancelar" ? "Cancelar cita" : fase === "mover" || fase === "revisar" ? "Cambiar la hora" : "Gestiona tu cita"}
        onAtras={fase === "menu" ? undefined : () => setFase(fase === "revisar" ? "mover" : "menu")}
      />
      <main className="mx-auto flex max-w-xl flex-col gap-4 px-4 pt-5">
        {error && <Aviso>{error}</Aviso>}
        {fase === "menu" && (
          <>
            <Resumen datos={datosCita} />
            <div className="grid gap-3 sm:grid-cols-2">
              <button type="button" onClick={() => setFase("mover")} className="flex min-h-14 items-center justify-center gap-2 rounded-2xl bg-noche font-bold text-marfil">
                <CalendarClock aria-hidden /> Cambiar la hora
              </button>
              <button type="button" onClick={() => setFase("cancelar")} className="flex min-h-14 items-center justify-center gap-2 rounded-2xl bg-white font-bold text-red-700 ring-1 ring-red-200">
                <XCircle aria-hidden /> Cancelar cita
              </button>
            </div>
          </>
        )}
        {fase === "cancelar" && (
          <>
            <Aviso tono="info">
              Vas a cancelar tu cita del <strong>{fechaLarga(cita.inicio, cita.sede.zona)}</strong> ({rangoHoras(cita.inicio, cita.fin, cita.sede.zona)}) con{" "}
              {cita.barbero.nombre}. El horario quedará libre para otra persona.
            </Aviso>
            <BotonPrincipal cargando={enviando} onClick={() => void ejecutar({ accion: "cancelar", version: cita.version })}>
              Sí, cancelar mi cita
            </BotonPrincipal>
          </>
        )}
        {fase === "mover" && (
          <>
            <PasoHora
              zona={cita.sede.zona}
              dias={dias}
              semana={semana}
              onSemana={setSemana}
              fecha={fecha}
              onFecha={(f) => {
                setFecha(f);
                setHueco(null);
              }}
              huecos={huecos}
              hueco={hueco}
              onHueco={(h) => {
                setHueco(h);
                setTarifaNueva(null);
              }}
              cualquiera={false}
              onReintentarDias={() => setRecarga((n) => n + 1)}
              onReintentarHuecos={() => setRecarga((n) => n + 1)}
            />
            <BotonPrincipal disabled={!hueco} onClick={() => setFase("revisar")}>
              Revisar el cambio
            </BotonPrincipal>
          </>
        )}
        {fase === "revisar" && hueco && (
          <>
            <Aviso tono="info">
              Antes: {capitalizar(fechaLarga(cita.inicio, cita.sede.zona))}, {rangoHoras(cita.inicio, cita.fin, cita.sede.zona)}.
            </Aviso>
            <Resumen datos={{ ...datosCita, inicio: hueco.inicio, fin: hueco.fin, precio: tarifaNueva ?? hueco.precio }} />
            {tarifaNueva && (
              <Aviso tono="info">La tarifa vigente es {formatoSoles(tarifaNueva)}. Si confirmas, se aplicará este importe.</Aviso>
            )}
            <BotonPrincipal
              cargando={enviando}
              onClick={() =>
                void ejecutar({
                  accion: "reprogramar",
                  version: cita.version,
                  horarioId: hueco.horarioId,
                  inicio: hueco.inicio,
                  precioEsperado: tarifaNueva ?? hueco.precio,
                })
              }
            >
              {tarifaNueva ? `Aceptar ${formatoSoles(tarifaNueva)} y cambiar` : "Confirmar el cambio"}
            </BotonPrincipal>
          </>
        )}
      </main>
    </div>
  );
}
