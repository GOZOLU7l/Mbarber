"use client";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { ExternalLink, RotateCcw, Send } from "lucide-react";
import { Logo } from "@/components/marca/Logo";
import { MARCA } from "@/lib/config/marca";

type Contenido =
  | { tipo: "texto"; texto: string }
  | { tipo: "boton"; titulo: string }
  | { tipo: "botones"; texto: string; botones: { id: string; titulo: string }[] }
  | { tipo: "enlace"; texto: string; boton: string; url: string }
  | { tipo: "lista"; texto: string; boton: string; filas: { id: string; titulo: string; descripcion?: string }[] }
  | { tipo: "imagen"; caption: string; citaId: string }
  | { tipo: "plantilla"; nombre: string; parametros: string[]; payloadBoton?: string };

interface Mensaje {
  id: string;
  direccion: "entrante" | "saliente";
  contenido: Contenido;
  creado: string;
}

const CLIENTES = [
  { numero: "+51900000001", nombre: "Andrés", etiqueta: "Andrés (perfil con nombre)" },
  { numero: "+51900000002", nombre: "Lucía Fernández", etiqueta: "Lucía (perfil con nombre)" },
  { numero: "+51900000003", nombre: "", etiqueta: "Cliente sin nombre de perfil" },
];

/** Simulador de WhatsApp para desarrollo y Preview aislada. Usa la misma lógica que el webhook real. */
// El número elegido se recuerda en la pestaña (sessionStorage) para volver desde /reservar al mismo chat.
const CLAVE_NUMERO = "davila:demo:numero";
const EVENTO_NUMERO = "davila:demo:numero";
function suscribirNumero(aviso: () => void) {
  window.addEventListener(EVENTO_NUMERO, aviso);
  return () => window.removeEventListener(EVENTO_NUMERO, aviso);
}
function leerNumero(): string {
  const g = sessionStorage.getItem(CLAVE_NUMERO);
  return CLIENTES.some((c) => c.numero === g) ? g! : CLIENTES[0]!.numero;
}
function guardarNumero(n: string) {
  sessionStorage.setItem(CLAVE_NUMERO, n);
  window.dispatchEvent(new Event(EVENTO_NUMERO));
}

/** Simulador de WhatsApp para desarrollo y Preview aislada. Usa la misma lógica que el webhook real. */
export function ChatSimulador() {
  const numero = useSyncExternalStore(suscribirNumero, leerNumero, () => CLIENTES[0]!.numero);
  const perfil = CLIENTES.find((c) => c.numero === numero)?.nombre ?? "";
  // La transcripción se guarda junto con su número: una respuesta de otro número nunca se muestra.
  const [chat, setChat] = useState<{ numero: string; mensajes: Mensaje[] } | null>(null);
  const mensajes = chat?.numero === numero ? chat.mensajes : [];
  const [texto, setTexto] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fin = useRef<HTMLDivElement>(null);

  const cargar = useCallback(async () => {
    const r = await fetch(`/api/demo/chat?numero=${encodeURIComponent(numero)}`, { cache: "no-store" });
    if (r.ok) setChat({ numero, mensajes: ((await r.json()) as { mensajes: Mensaje[] }).mensajes });
  }, [numero]);

  useEffect(() => {
    const primera = setTimeout(() => void cargar(), 0);
    const t = setInterval(() => document.visibilityState === "visible" && void cargar(), 4000);
    const alVolver = () => void cargar();
    window.addEventListener("focus", alVolver);
    return () => {
      clearTimeout(primera);
      clearInterval(t);
      window.removeEventListener("focus", alVolver);
    };
  }, [cargar]);

  useEffect(() => {
    fin.current?.scrollIntoView({ block: "end" });
  }, [mensajes.length]);

  async function enviar(cuerpo: { texto?: string; boton?: { id: string; titulo: string } }) {
    setEnviando(true);
    setError(null);
    try {
      const r = await fetch("/api/demo/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ numero, nombrePerfil: perfil || undefined, ...cuerpo }),
      });
      const datos = (await r.json()) as { mensajes?: Mensaje[]; error?: { mensaje: string } };
      if (!r.ok) throw new Error(datos.error?.mensaje ?? "Error");
      setChat({ numero, mensajes: datos.mensajes ?? [] });
      setTexto("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo enviar");
    } finally {
      setEnviando(false);
    }
  }

  async function reiniciar() {
    await fetch(`/api/demo/chat?numero=${encodeURIComponent(numero)}`, { method: "DELETE" });
    setChat({ numero, mensajes: [] });
  }

  return (
    <div className="flex min-h-dvh flex-col bg-[#e9e2d6]">
      <div className="bg-amber-300 px-4 py-2 text-center text-xs font-bold text-noche">
        SIMULADOR · Ningún mensaje sale a WhatsApp real. Solo para desarrollo y Preview aislada.
      </div>
      <header className="flex flex-wrap items-center gap-3 bg-noche px-4 py-3 text-marfil">
        <Logo claro compacto />
        <div className="min-w-0 flex-1">
          <p className="font-bold">{MARCA.nombre}</p>
          <p className="text-xs text-marfil/70">Cuenta de empresa · simulador</p>
        </div>
        <label className="flex items-center gap-2 text-xs">
          <span className="sr-only">Cliente simulado</span>
          <select
            value={numero}
            onChange={(e) => {
              setError(null);
              guardarNumero(e.target.value);
            }}
            className="min-h-11 rounded-lg bg-noche-2 px-2 text-marfil ring-1 ring-marfil/20"
          >
            {CLIENTES.map((c) => (
              <option key={c.numero} value={c.numero}>
                {c.etiqueta} · {c.numero}
              </option>
            ))}
          </select>
        </label>
        <button type="button" onClick={() => void reiniciar()} className="grid h-11 w-11 place-items-center rounded-full bg-noche-2" aria-label="Reiniciar conversación">
          <RotateCcw size={18} aria-hidden />
        </button>
      </header>

      <main className="mx-auto flex w-full max-w-xl flex-1 flex-col gap-2 overflow-y-auto px-3 py-4" aria-live="polite" aria-label="Conversación">
        {mensajes.length === 0 && (
          <p className="mx-auto mt-6 max-w-xs rounded-xl bg-white/70 p-3 text-center text-sm text-noche/70">
            Escribe «{MARCA.mensajeInicial}» para empezar.
          </p>
        )}
        {mensajes.map((m) => (
          <Burbuja key={m.id} m={m} numero={numero} onBoton={(b) => void enviar({ boton: b })} deshabilitado={enviando} />
        ))}
        <div ref={fin} />
      </main>

      <form
        className="pb-seguro sticky bottom-0 border-t border-noche/10 bg-[#f0ebe3] px-3 pt-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (texto.trim()) void enviar({ texto: texto.trim() });
        }}
      >
        <div className="mx-auto flex max-w-xl flex-col gap-2">
          {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
          <div className="flex gap-2 overflow-x-auto">
            {[MARCA.mensajeInicial, "Quiero cambiar mi cita"].map((t) => (
              <button key={t} type="button" disabled={enviando} onClick={() => void enviar({ texto: t })} className="min-h-11 shrink-0 rounded-full bg-white px-4 text-sm font-semibold ring-1 ring-noche/10">
                {t}
              </button>
            ))}
          </div>
          <div className="flex gap-2">
            <label className="sr-only" htmlFor="texto-chat">Mensaje</label>
            <input
              id="texto-chat"
              value={texto}
              onChange={(e) => setTexto(e.target.value)}
              placeholder="Escribe un mensaje"
              className="min-h-12 flex-1 rounded-full bg-white px-4 ring-1 ring-noche/10"
              maxLength={500}
              autoComplete="off"
            />
            <button type="submit" disabled={enviando || !texto.trim()} className="grid h-12 w-12 place-items-center rounded-full bg-emerald-600 text-white disabled:opacity-50" aria-label="Enviar">
              <Send size={20} aria-hidden />
            </button>
          </div>
        </div>
      </form>
    </div>
  );
}

function Burbuja({
  m,
  numero,
  onBoton,
  deshabilitado,
}: {
  m: Mensaje;
  numero: string;
  onBoton: (b: { id: string; titulo: string }) => void;
  deshabilitado: boolean;
}) {
  const propio = m.direccion === "entrante";
  const c = m.contenido;
  const hora = new Date(m.creado).toLocaleTimeString("es-PE", { hour: "numeric", minute: "2-digit", timeZone: "America/Lima" });
  const base = `max-w-[85%] rounded-2xl px-3 py-2 text-[15px] shadow-sm ${propio ? "self-end rounded-br-sm bg-[#d9fdd3]" : "self-start rounded-bl-sm bg-white"}`;
  const pie = <span className="mt-1 block text-right text-[11px] text-noche/50">{hora}</span>;
  const textoConSaltos = (t: string) => <p className="whitespace-pre-line break-words">{t}</p>;

  switch (c.tipo) {
    case "texto":
      return <div className={base} data-testid="burbuja">{textoConSaltos(c.texto)}{pie}</div>;
    case "boton":
      return <div className={base} data-testid="burbuja"><p className="font-semibold">↩ {c.titulo}</p>{pie}</div>;
    case "botones":
      return (
        <div className={`${base} flex flex-col`} data-testid="burbuja">
          {textoConSaltos(c.texto)}
          {pie}
          <div className="-mx-3 mt-1 flex flex-col border-t border-noche/10">
            {c.botones.map((b) => (
              <button key={b.id} type="button" disabled={deshabilitado} onClick={() => onBoton(b)} className="min-h-11 border-b border-noche/5 font-semibold text-sky-700 last:border-b-0 disabled:opacity-50">
                {b.titulo}
              </button>
            ))}
          </div>
        </div>
      );
    case "enlace":
      return (
        <div className={`${base} flex flex-col`} data-testid="burbuja">
          {textoConSaltos(c.texto)}
          {pie}
          <a href={c.url} className="-mx-3 mt-1 flex min-h-11 items-center justify-center gap-2 border-t border-noche/10 font-semibold text-sky-700">
            <ExternalLink size={16} aria-hidden /> {c.boton}
          </a>
        </div>
      );
    case "lista":
      return (
        <div className={`${base} flex flex-col`} data-testid="burbuja">
          {textoConSaltos(c.texto)}
          <div className="-mx-3 mt-1 flex flex-col border-t border-noche/10">
            {c.filas.map((f) => (
              <button key={f.id} type="button" disabled={deshabilitado} onClick={() => onBoton({ id: f.id, titulo: f.titulo })} className="min-h-11 border-b border-noche/5 px-3 py-1 text-left last:border-b-0">
                <span className="block font-semibold text-sky-700">{f.titulo}</span>
                {f.descripcion && <span className="block text-xs text-noche/60">{f.descripcion}</span>}
              </button>
            ))}
          </div>
          {pie}
        </div>
      );
    case "imagen":
      return (
        <figure className={base} data-testid="tarjeta">
          <img src={`/api/demo/tarjeta/${c.citaId}?numero=${encodeURIComponent(numero)}`} alt="Tarjeta de tu cita confirmada" className="w-full rounded-xl" />
          <figcaption className="mt-1">{c.caption}</figcaption>
          {pie}
        </figure>
      );
    case "plantilla":
      return (
        <div className={base} data-testid="burbuja">
          <p className="text-xs font-bold text-noche/50">Plantilla {c.nombre}</p>
          {textoConSaltos(c.parametros.join("\n"))}
          {c.payloadBoton && (
            <button type="button" onClick={() => onBoton({ id: c.payloadBoton!, titulo: "Confirmado" })} className="mt-1 min-h-11 w-full font-semibold text-sky-700">
              Confirmado
            </button>
          )}
          {pie}
        </div>
      );
  }
}
