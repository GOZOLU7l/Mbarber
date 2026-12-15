// Moneda, zona horaria, fechas y teléfonos. Sin dependencias de servidor.
import { MARCA } from "@/lib/config/marca";

/** Convierte "35.00" | "35" | "35.5" a céntimos enteros, sin pasar por coma flotante. */
export function aCentimos(valor: string): number {
  const limpio = valor.trim();
  if (!/^\d+(\.\d{1,2})?$/.test(limpio)) throw new Error(`Importe inválido: ${valor}`);
  const [entero, dec = ""] = limpio.split(".");
  return Number(entero) * 100 + Number((dec + "00").slice(0, 2));
}

export function deCentimos(centimos: number): string {
  const signo = centimos < 0 ? "-" : "";
  const abs = Math.abs(centimos);
  return `${signo}${Math.floor(abs / 100)}.${String(abs % 100).padStart(2, "0")}`;
}

/** «S/ 35.00» con dos decimales, formato es-PE. */
export function formatoSoles(valor: string | number): string {
  const centimos = typeof valor === "number" ? Math.round(valor * 100) : aCentimos(valor);
  const [entero, dec] = deCentimos(centimos).split(".");
  const miles = entero!.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return `S/ ${miles}.${dec}`;
}

export function rangoSoles(min: string, max: string): string {
  return aCentimos(min) === aCentimos(max) ? formatoSoles(min) : `${formatoSoles(min)} – ${formatoSoles(max)}`;
}

export function duracionTexto(min: number): string {
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60);
  const m = min % 60;
  return m === 0 ? `${h} h` : `${h} h ${m} min`;
}

export function rangoDuracion(min: number, max: number): string {
  return min === max ? duracionTexto(min) : `${duracionTexto(min)} – ${duracionTexto(max)}`;
}

const cacheFormatos = new Map<string, Intl.DateTimeFormat>();
function formato(zona: string, opciones: Intl.DateTimeFormatOptions): Intl.DateTimeFormat {
  const clave = zona + JSON.stringify(opciones);
  let f = cacheFormatos.get(clave);
  if (!f) {
    f = new Intl.DateTimeFormat(MARCA.locale, { timeZone: zona, ...opciones });
    cacheFormatos.set(clave, f);
  }
  return f;
}

/** «10:30 a. m.» en la zona de la sede, aunque el dispositivo esté en otro país. */
export function hora12(fecha: Date | string, zona: string = MARCA.zonaPorDefecto): string {
  return formato(zona, { hour: "numeric", minute: "2-digit", hour12: true })
    .format(new Date(fecha))
    .replace(/ /g, " ");
}

/** «10:30 a 11:30 a. m.» o «12:30 p. m. a 1:00 p. m.» */
export function rangoHoras(inicio: Date | string, fin: Date | string, zona: string = MARCA.zonaPorDefecto): string {
  const a = hora12(inicio, zona);
  const b = hora12(fin, zona);
  const sufijoA = a.slice(-5);
  const sufijoB = b.slice(-5);
  if (sufijoA === sufijoB) return `${a.slice(0, -6)} a ${b}`;
  return `${a} a ${b}`;
}

/** «miércoles 9 de diciembre» */
export function fechaLarga(fecha: Date | string, zona: string = MARCA.zonaPorDefecto, conAnio = false): string {
  return formato(zona, { weekday: "long", day: "numeric", month: "long", ...(conAnio ? { year: "numeric" } : {}) })
    .format(new Date(fecha))
    .replace(",", "");
}

export function capitalizar(texto: string): string {
  return texto.charAt(0).toUpperCase() + texto.slice(1);
}

/** Fecha civil (YYYY-MM-DD) de un instante en la zona indicada. */
export function fechaEnZona(fecha: Date | string, zona: string = MARCA.zonaPorDefecto): string {
  const partes = formato(zona, { year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(new Date(fecha));
  const v = (t: string) => partes.find((p) => p.type === t)?.value ?? "";
  return `${v("year")}-${v("month")}-${v("day")}`;
}

/** Hora del día (0–23) en la zona indicada. */
export function horaDelDia(fecha: Date | string, zona: string = MARCA.zonaPorDefecto): number {
  const h = formato(zona, { hour: "2-digit", hourCycle: "h23" }).format(new Date(fecha));
  return Number(h);
}

/** Suma días a una fecha civil YYYY-MM-DD. */
export function sumarDias(fechaCivil: string, dias: number): string {
  const d = new Date(`${fechaCivil}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + dias);
  return d.toISOString().slice(0, 10);
}

/** Datos de un día civil para el calendario: «lun», «15», «dic». */
export function partesDia(fechaCivil: string) {
  const d = new Date(`${fechaCivil}T12:00:00Z`);
  const f = (o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat(MARCA.locale, { timeZone: "UTC", ...o }).format(d);
  return {
    semana: f({ weekday: "short" }).replace(".", ""),
    dia: f({ day: "numeric" }),
    mes: f({ month: "short" }).replace(".", ""),
    largo: f({ weekday: "long", day: "numeric", month: "long" }),
  };
}

/**
 * Normaliza un número a E.164. Los remitentes de Meta llegan sin «+» (p. ej. 51987654321).
 * Un número peruano de 9 dígitos que empieza en 9 recibe el prefijo +51.
 * Devuelve null si no es válido.
 */
export function normalizarTelefono(entrada: string): string | null {
  const digitos = entrada.replace(/[^\d+]/g, "");
  let n = digitos.startsWith("+") ? digitos.slice(1) : digitos;
  if (n.startsWith("00")) n = n.slice(2);
  if (/^9\d{8}$/.test(n)) n = `51${n}`;
  if (!/^[1-9]\d{6,14}$/.test(n)) return null;
  return `+${n}`;
}

/** «+51 987 *** 321» para listados del personal. */
export function enmascararTelefono(e164: string | null): string {
  if (!e164) return "—";
  if (e164.length < 8) return e164;
  return `${e164.slice(0, 3)} ${e164.slice(3, 6)} *** ${e164.slice(-3)}`;
}

/** Enlace wa.me para abrir el chat con un mensaje preparado (lo envía la persona). */
export function enlaceWhatsApp(numeroE164: string, texto: string = MARCA.mensajeInicial): string {
  return `https://wa.me/${numeroE164.replace(/\D/g, "")}?text=${encodeURIComponent(texto)}`;
}

export function iniciales(nombre: string): string {
  const partes = nombre.trim().split(/\s+/).filter(Boolean);
  const ini = partes.length > 1 ? partes[0]!.charAt(0) + partes[partes.length - 1]!.charAt(0) : nombre.slice(0, 2);
  return ini.toUpperCase();
}

/** Primer nombre para saludar («Lucía Fernández» → «Lucía»). */
export function primerNombre(nombre: string): string {
  return nombre.trim().split(/\s+/)[0] ?? nombre;
}
