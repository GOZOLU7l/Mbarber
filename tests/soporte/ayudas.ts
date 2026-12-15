import postgres from "postgres";
import { createHash, randomBytes } from "node:crypto";
import { afterAll } from "vitest";
import { URL_ADMIN } from "./config";

// Conexión de superusuario SOLO para preparar escenarios (crear turnos, enlaces, mover relojes).
// Lo que se prueba siempre corre con el rol davila_app a través del código de la aplicación.
let adminSql: postgres.Sql | null = null;
export function admin(): postgres.Sql {
  adminSql ??= postgres(URL_ADMIN, { max: 2, onnotice: () => {} });
  return adminSql;
}
afterAll(async () => {
  await adminSql?.end({ timeout: 5 });
  adminSql = null;
});

/** Fecha (YYYY-MM-DD) en Lima, n días desde hoy. */
export function fechaLima(n: number): string {
  const hoy = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Lima" }).format(new Date());
  const d = new Date(`${hoy}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** Instante para una fecha y hora de Lima (UTC−5, sin horario de verano). */
export function instante(fecha: string, hhmm: string): Date {
  return new Date(`${fecha}T${hhmm}:00-05:00`);
}

export interface IdsDemo {
  sede: string;
  barbero: Record<"Brayan" | "Mateo" | "Carlos", string>;
  servicio: Record<"Corte clásico" | "Degradado" | "Corte y barba" | "Perfilado de barba", string>;
}

export async function idsDemo(): Promise<IdsDemo> {
  const sql = admin();
  const [sede] = await sql<{ id: string }[]>`SELECT id::text FROM barberia.sedes ORDER BY id LIMIT 1`;
  const barberos = await sql<{ id: string; nombre: string }[]>`SELECT id::text, nombre FROM barberia.barberos`;
  const servicios = await sql<{ id: string; nombre: string }[]>`SELECT id::text, nombre FROM barberia.servicios`;
  return {
    sede: sede!.id,
    barbero: Object.fromEntries(barberos.map((b) => [b.nombre, b.id])) as IdsDemo["barbero"],
    servicio: Object.fromEntries(servicios.map((s) => [s.nombre, s.id])) as IdsDemo["servicio"],
  };
}

/** Crea un turno (horario) para un barbero en una fecha de Lima. */
export async function turno(barberoId: string, fecha: string, desde: string, hasta: string): Promise<string> {
  const [h] = await admin()<{ id: string }[]>`
    INSERT INTO barberia.horarios (barbero_id, inicio, fin)
    VALUES (${barberoId}, ${instante(fecha, desde)}, ${instante(fecha, hasta)}) RETURNING id::text`;
  return h!.id;
}

/** Jornada de demostración: 9–13 y 14–19. Devuelve [mañana, tarde]. */
export async function jornada(barberoId: string, fecha: string): Promise<[string, string]> {
  return [await turno(barberoId, fecha, "09:00", "13:00"), await turno(barberoId, fecha, "14:00", "19:00")];
}

/** Cliente con WhatsApp verificado (número de demostración +5190000XXXX, nunca recibe mensajes reales). */
export async function cliente(nombre = "Andrés"): Promise<{ id: string; whatsapp: string }> {
  for (;;) {
    const numero = `+5190000${String(1000 + Math.floor(Math.random() * 9000))}`;
    const [c] = await admin()<{ id: string }[]>`
      INSERT INTO barberia.clientes (nombre, whatsapp, origen) VALUES (${nombre}, ${numero}, 'whatsapp')
      ON CONFLICT DO NOTHING RETURNING id::text`;
    if (c) return { id: c.id, whatsapp: numero };
  }
}

export function hash(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

/** Crea un enlace como lo haría la cola (token aleatorio; en la base solo queda el hash). */
export async function enlace(
  clienteId: string,
  o: { alcance?: "reserva" | "gestion"; citaId?: string; venceMin?: number } = {},
): Promise<string> {
  const token = randomBytes(32).toString("base64url");
  await admin()`
    INSERT INTO barberia.enlaces_reserva (cliente_id, token_hash, vence_en, alcance, cita_id)
    VALUES (${clienteId}, ${hash(token)}, now() + make_interval(mins => ${o.venceMin ?? 20}),
            ${o.alcance ?? "reserva"}, ${o.citaId ?? null})`;
  return token;
}

/** Datos de reserva para un hueco ofrecido. */
export function datosReserva(
  ids: IdsDemo,
  h: { barberoId: string; servicioId: string; horarioId: string; inicio: Date; precio: string; duracion: number },
  extra: Partial<{ cualquiera: boolean; clave: string }> = {},
) {
  return {
    clave: extra.clave ?? crypto.randomUUID(),
    sedeId: ids.sede,
    barberoId: h.barberoId,
    servicioId: h.servicioId,
    horarioId: h.horarioId,
    inicio: h.inicio.toISOString(),
    precioEsperado: h.precio,
    duracionEsperada: h.duracion,
    cualquiera: extra.cualquiera ?? false,
  };
}
