import "server-only";

export type CodigoError =
  | "no_autorizado"
  | "prohibido"
  | "origen_invalido"
  | "datos_invalidos"
  | "limite"
  | "sesion_vencida"
  | "enlace_invalido"
  | "hora_ocupada"
  | "hora_invalida"
  | "tarifa_cambiada"
  | "oferta_inactiva"
  | "clave_reutilizada"
  | "ya_reservado"
  | "estado_invalido"
  | "no_encontrado"
  | "conflicto"
  | "configuracion"
  | "interno";

export class ErrorApp extends Error {
  constructor(
    public codigo: CodigoError,
    public estado: number,
    mensaje: string,
    public extra: Record<string, unknown> = {},
  ) {
    super(mensaje);
  }
}

interface ErrorPg {
  code?: string;
  message?: string;
}

/** Traduce errores de PostgreSQL a errores de la aplicación sin filtrar detalles internos. */
export function traducirErrorPg(e: unknown): ErrorApp | null {
  if (e instanceof ErrorApp) return e;
  const pg = e as ErrorPg;
  if (!pg || typeof pg !== "object" || typeof pg.code !== "string") return null;
  switch (pg.code) {
    case "23P01":
      return new ErrorApp("hora_ocupada", 409, "Esa hora acaba de ocuparse. Elige otra.");
    case "P0002":
      return new ErrorApp("estado_invalido", 409, pg.message ?? "Cambio de estado no permitido.");
    case "P0001": {
      const m = pg.message ?? "";
      if (m.startsWith("Enlace")) return new ErrorApp("enlace_invalido", 410, "El enlace venció o ya se utilizó.");
      if (m.includes("futura")) return new ErrorApp("hora_invalida", 422, "La cita debe ser en el futuro.");
      if (m.includes("caber")) return new ErrorApp("hora_invalida", 422, "El servicio no cabe en ese turno.");
      if (m.includes("Reprograma")) return new ErrorApp("conflicto", 409, m);
      return new ErrorApp("conflicto", 409, "No se pudo completar la operación.");
    }
    case "P0003": // INTO STRICT sin filas: oferta o turno inexistente/inactivo
    case "23503":
      return new ErrorApp("oferta_inactiva", 409, "El barbero, servicio o turno ya no está disponible.");
    case "23505":
      return new ErrorApp("conflicto", 409, "El registro ya existe.");
    case "23514":
    case "22P02":
    case "22007":
    case "22008":
      return new ErrorApp("datos_invalidos", 422, "Datos inválidos.");
    default:
      return null;
  }
}

export function aErrorApp(e: unknown): ErrorApp {
  const t = traducirErrorPg(e);
  if (t) return t;
  console.error("[error interno]", e instanceof Error ? e.message : "desconocido");
  return new ErrorApp("interno", 500, "Ocurrió un problema. Inténtalo de nuevo.");
}
