import "server-only";
import { z } from "zod";

// Variables privadas: solo se leen en el servidor y nunca llevan NEXT_PUBLIC_.
const esquema = z.object({
  DATABASE_URL: z.string().min(1, "Falta DATABASE_URL"),
  APP_URL: z.url({ message: "APP_URL debe ser una URL (https://… o http://localhost:3000)" }),
  SESSION_SECRET: z.string().min(32, "SESSION_SECRET debe tener al menos 32 caracteres"),
  WHATSAPP_MODE: z.enum(["simulator", "cloud", "off"]).default("off"),
  WHATSAPP_BUSINESS_NUMBER: z.string().optional(),
  WHATSAPP_PHONE_NUMBER_ID: z.string().optional(),
  WHATSAPP_ACCESS_TOKEN: z.string().optional(),
  WHATSAPP_APP_SECRET: z.string().optional(),
  WHATSAPP_VERIFY_TOKEN: z.string().optional(),
  WHATSAPP_GRAPH_VERSION: z
    .string()
    .regex(/^v\d+\.\d+$/, "WHATSAPP_GRAPH_VERSION tiene formato vNN.N")
    .optional()
    .or(z.literal("")),
  RESERVATION_LINK_TTL_MINUTES: z.coerce.number().int().min(5).max(120).default(20),
  CRON_SECRET: z.string().optional(),
  VERCEL_ENV: z.string().optional(),
});

export type Entorno = z.infer<typeof esquema>;

let cache: Entorno | null = null;

function leerEntorno() {
  const limpio = Object.fromEntries(
    Object.entries(process.env).map(([k, v]) => [k, v === "" ? undefined : v]),
  );
  return esquema.safeParse(limpio);
}

export function env(): Entorno {
  if (cache) return cache;
  const r = leerEntorno();
  if (!r.success) {
    const detalle = r.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ");
    throw new Error(`Configuración incompleta: ${detalle}`);
  }
  cache = r.data;
  return cache;
}

/**
 * Nombres de las variables que faltan o son inválidas (nunca sus valores).
 * Lista vacía = configuración completa. Lo usa el proxy para mostrar «en configuración».
 */
export function variablesFaltantes(): string[] {
  if (cache) return [];
  const r = leerEntorno();
  if (r.success) {
    cache = r.data;
    return [];
  }
  return [...new Set(r.error.issues.map((i) => String(i.path[0] ?? "?")))].sort();
}

export function esProduccion(): boolean {
  return process.env.VERCEL_ENV === "production";
}

export type ModoWhatsApp = "simulator" | "cloud" | "off";

export interface EstadoWhatsApp {
  modo: ModoWhatsApp;
  configurado: ModoWhatsApp;
  aviso: string | null;
}

/** Modo efectivo: el simulador nunca corre en producción y «cloud» exige credenciales completas. */
export function estadoWhatsApp(): EstadoWhatsApp {
  const e = env();
  const configurado = e.WHATSAPP_MODE;
  if (configurado === "simulator" && esProduccion()) {
    return { modo: "off", configurado, aviso: "El simulador está bloqueado en producción. WhatsApp quedó desactivado." };
  }
  if (configurado === "cloud") {
    const faltan = (
      [
        "WHATSAPP_PHONE_NUMBER_ID",
        "WHATSAPP_ACCESS_TOKEN",
        "WHATSAPP_APP_SECRET",
        "WHATSAPP_VERIFY_TOKEN",
        "WHATSAPP_GRAPH_VERSION",
        "WHATSAPP_BUSINESS_NUMBER",
      ] as const
    ).filter((k) => !e[k]);
    if (faltan.length > 0) {
      return { modo: "off", configurado, aviso: `Faltan variables de Meta: ${faltan.join(", ")}. WhatsApp quedó desactivado.` };
    }
  }
  if (configurado === "off") {
    return { modo: "off", configurado, aviso: "WhatsApp está desactivado (WHATSAPP_MODE=off). No se envían mensajes." };
  }
  return { modo: configurado, configurado, aviso: null };
}

export function simuladorHabilitado(): boolean {
  return estadoWhatsApp().modo === "simulator";
}

/** Origen estable configurado. Nunca se usa la cabecera Host para generar enlaces. */
export function appUrl(): URL {
  return new URL(env().APP_URL);
}

/** Número del negocio para wa.me, si está configurado. */
export function numeroNegocio(): string | null {
  const n = env().WHATSAPP_BUSINESS_NUMBER;
  if (!n) return null;
  const d = n.replace(/\D/g, "");
  return d.length >= 7 ? `+${d}` : null;
}
