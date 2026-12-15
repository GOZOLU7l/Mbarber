import "server-only";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { ImageResponse } from "next/og";
import { MARCA } from "@/lib/config/marca";
import { capitalizar, duracionTexto, fechaLarga, formatoSoles, iniciales, rangoHoras } from "@/lib/formato";
import type { CitaDetalle } from "@/lib/server/citas";

type Fuente = { name: string; data: ArrayBuffer; weight: 400 | 600 | 700 | 800; style: "normal" | "italic" };

let fuentes: Fuente[] | null = null;
async function cargarFuentes(): Promise<Fuente[]> {
  if (fuentes) return fuentes;
  const dir = path.join(process.cwd(), "assets", "fonts");
  const leer = async (f: string) => {
    const b = await readFile(path.join(dir, f));
    return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;
  };
  fuentes = [
    { name: "Barlow", data: await leer("barlow-condensed-latin-800-italic.woff"), weight: 800, style: "italic" },
    { name: "Barlow", data: await leer("barlow-condensed-latin-700-normal.woff"), weight: 700, style: "normal" },
    { name: "Inter", data: await leer("inter-latin-400-normal.woff"), weight: 400, style: "normal" },
    { name: "Inter", data: await leer("inter-latin-600-normal.woff"), weight: 600, style: "normal" },
  ];
  return fuentes;
}

/** Solo se descargan fotos del Storage del propio proyecto, con tamaño y tipo acotados. */
async function fotoComoDataUrl(url: string | null): Promise<string | null> {
  if (!url) return null;
  try {
    const permitido = process.env.NEXT_PUBLIC_SUPABASE_URL ? new URL(process.env.NEXT_PUBLIC_SUPABASE_URL).host : null;
    const u = new URL(url);
    if (u.protocol !== "https:" || !permitido || u.host !== permitido) return null;
    const res = await fetch(u, { signal: AbortSignal.timeout(4000), cache: "no-store" });
    const tipo = res.headers.get("content-type") ?? "";
    if (!res.ok || !/^image\/(png|jpeg)$/.test(tipo)) return null;
    const bytes = Buffer.from(await res.arrayBuffer());
    if (bytes.length > 2 * 1024 * 1024) return null;
    return `data:${tipo};base64,${bytes.toString("base64")}`;
  } catch {
    return null;
  }
}

/** Tarjeta PNG privada de la cita confirmada (1080×1350). No se guarda en Storage. */
/** Recorta en un límite de palabra y añade «…» (carácter incluido en las fuentes locales). */
function recortar(texto: string, max: number): string {
  if (texto.length <= max) return texto;
  const corte = texto.slice(0, max - 1);
  const espacio = corte.lastIndexOf(" ");
  return `${(espacio > max * 0.6 ? corte.slice(0, espacio) : corte).replace(/[\s,.;:—–-]+$/, "")}…`;
}

export async function renderTarjeta(c: CitaDetalle): Promise<Uint8Array> {
  const [f, foto] = await Promise.all([cargarFuentes(), fotoComoDataUrl(c.barbero.fotoUrl)]);
  const { noche, naranja, marfil } = MARCA.colores;
  const fila = (etiqueta: string, valor: string) => (
    <div style={{ display: "flex", flexDirection: "column", marginBottom: 26 }}>
      <div style={{ fontFamily: "Inter", fontWeight: 600, fontSize: 24, color: "#94a3b8", letterSpacing: 2 }}>{etiqueta.toUpperCase()}</div>
      <div style={{ fontFamily: "Inter", fontWeight: 600, fontSize: 38, color: marfil, marginTop: 6 }}>{valor}</div>
    </div>
  );
  const respuesta = new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", background: noche }}>
        <div
          style={{
            display: "flex",
            height: 520,
            position: "relative",
            backgroundImage: `linear-gradient(180deg, ${naranja} 0%, ${naranja} 45%, ${noche} 100%)`,
          }}
        >
          <div style={{ position: "absolute", top: 48, left: 64, display: "flex", fontFamily: "Barlow", fontStyle: "italic", fontWeight: 800, fontSize: 52, color: noche }}>
            {MARCA.nombre.toUpperCase()}
          </div>
          <div
            style={{
              position: "absolute",
              top: 52,
              right: 64,
              display: "flex",
              background: noche,
              color: naranja,
              borderRadius: 999,
              padding: "10px 26px",
              fontFamily: "Inter",
              fontWeight: 600,
              fontSize: 26,
            }}
          >
            {/* Ícono en SVG: un carácter fuera de las fuentes locales haría que next/og descargue fuentes externas. */}
            <svg width="26" height="26" viewBox="0 0 24 24" style={{ marginRight: 10 }}>
              <path d="M5 12.5l4.5 4.5L19 7.5" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
            Cita confirmada
          </div>
          {foto ? (
            <img src={foto} width={420} height={420} style={{ position: "absolute", right: 64, bottom: 0, objectFit: "cover", borderRadius: 32 }} alt="" />
          ) : (
            <div
              style={{
                position: "absolute",
                right: 64,
                bottom: 30,
                width: 360,
                height: 360,
                borderRadius: 999,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                background: noche,
                color: naranja,
                fontFamily: "Barlow",
                fontStyle: "italic",
                fontWeight: 800,
                fontSize: 170,
              }}
            >
              {iniciales(c.barbero.nombre)}
            </div>
          )}
          <div style={{ position: "absolute", left: 64, bottom: 40, display: "flex", flexDirection: "column", maxWidth: 560 }}>
            <div style={{ fontFamily: "Inter", fontWeight: 600, fontSize: 28, color: marfil, opacity: 0.85 }}>Tu barbero</div>
            <div style={{ fontFamily: "Barlow", fontStyle: "italic", fontWeight: 800, fontSize: 110, lineHeight: 1, color: marfil }}>
              {recortar(c.barbero.nombre.toUpperCase(), 18)}
            </div>
          </div>
        </div>
        <div style={{ display: "flex", flexDirection: "column", padding: "48px 64px 0 64px", flexGrow: 1 }}>
          {fila("Cliente", recortar(c.cliente.nombre, 40))}
          {fila("Servicio", recortar(`${c.servicio.nombre} · ${duracionTexto(c.duracion)}`, 48))}
          {fila("Fecha", capitalizar(fechaLarga(c.inicio, c.sede.zona, true)))}
          {fila("Hora", rangoHoras(c.inicio, c.fin, c.sede.zona))}
          {fila("Dirección", recortar(`${c.sede.nombre} — ${c.sede.direccion}`, 100))}
        </div>
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            padding: "28px 64px",
            background: naranja,
            color: noche,
            fontFamily: "Inter",
            fontWeight: 600,
            fontSize: 28,
          }}
        >
          <div style={{ display: "flex" }}>{`${formatoSoles(c.precio)} · pago en el local`}</div>
          <div style={{ display: "flex" }}>{`Cita N.° ${c.id}`}</div>
        </div>
      </div>
    ),
    { width: 1080, height: 1350, fonts: f },
  );
  return new Uint8Array(await respuesta.arrayBuffer());
}
