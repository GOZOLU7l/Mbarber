export interface Boton {
  id: string; // hasta 256 caracteres
  titulo: string; // hasta 20 caracteres
}

export interface FilaLista {
  id: string;
  titulo: string; // hasta 24
  descripcion?: string; // hasta 72
}

export type MensajeSaliente =
  | { tipo: "texto"; texto: string }
  | { tipo: "botones"; texto: string; botones: Boton[] }
  | { tipo: "enlace"; texto: string; boton: string; url: string }
  | { tipo: "lista"; texto: string; boton: string; filas: FilaLista[] }
  | { tipo: "imagen"; png: Uint8Array; caption: string; ref: { citaId: string } }
  | { tipo: "plantilla"; nombre: string; idioma: string; parametros: string[]; payloadBoton?: string };

export interface ResultadoEnvio {
  idExterno: string;
}

/** Error definitivo: reintentar no ayudará (número inválido, demostración, plantilla rechazada). */
export class ErrorEnvioPermanente extends Error {}
/** Error temporal: se reintenta más tarde. */
export class ErrorEnvioTemporal extends Error {}
/** El proveedor no respondió a tiempo: el mensaje pudo salir. Requiere conciliación. */
export class ErrorEnvioIncierto extends Error {}

export interface Transporte {
  modo: "simulator" | "cloud";
  enviar(destino: string, mensaje: MensajeSaliente): Promise<ResultadoEnvio>;
}

/** Números reservados para demostración: nunca se les envía por la API real. */
export function esNumeroDemo(e164: string): boolean {
  return e164.startsWith("+5190000");
}
