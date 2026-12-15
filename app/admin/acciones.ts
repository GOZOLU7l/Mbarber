"use server";
import { headers } from "next/headers";
import { redirect, unstable_rethrow } from "next/navigation";
import { revalidatePath } from "next/cache";
import { randomBytes } from "node:crypto";
import { appUrl } from "@/lib/env";
import { clienteSupabaseServidor } from "@/lib/supabase/server";
import { actorPorUsuario, requerirActor, verificarAccesoCita } from "@/lib/server/personal";
import { ErrorApp, aErrorApp } from "@/lib/server/errores";
import { limitar } from "@/lib/server/limites";
import { hmacHex } from "@/lib/server/cripto";
import { cancelarCita, registrarEstado, reprogramarCita } from "@/lib/server/gestion";
import {
  atenderAyuda,
  conciliarMensaje,
  crearCitaLocal,
  eliminarTurno,
  generarTurnos,
  guardarBarbero,
  guardarOferta,
  guardarSede,
  guardarServicio,
  reintentarMensaje,
} from "@/lib/server/admin";
import { obtenerCita } from "@/lib/server/citas";
import { procesarCola } from "@/lib/whatsapp/cola";

function texto(f: FormData, k: string): string {
  const v = f.get(k);
  return typeof v === "string" ? v.trim() : "";
}
function opcional(f: FormData, k: string): string | undefined {
  return texto(f, k) || undefined;
}

/** Hora elegida en <SelectorHoras>: {horarioId, inicio, precio}. */
function leerHueco(f: FormData): { horarioId: string; inicio: string; precio: string } {
  try {
    const h = JSON.parse(texto(f, "hueco")) as { horarioId?: unknown; inicio?: unknown; precio?: unknown };
    if (typeof h.horarioId === "string" && typeof h.inicio === "string" && typeof h.precio === "string") {
      return { horarioId: h.horarioId, inicio: h.inicio, precio: h.precio };
    }
  } catch {
    // sigue abajo
  }
  throw new ErrorApp("datos_invalidos", 422, "Elige una hora.");
}

/** Vuelve a la página con un mensaje breve (sin datos personales en la URL). */
function volver(ruta: string, tipo: "ok" | "error", mensaje: string): never {
  const u = new URL(ruta, "http://x");
  u.searchParams.set(tipo, mensaje.slice(0, 160));
  redirect(`${u.pathname}${u.search}`);
}

function mensajeDe(e: unknown): string {
  unstable_rethrow(e); // deja pasar redirect() y notFound()
  if (e instanceof ErrorApp) return e.message;
  if (e && typeof e === "object" && "issues" in e) return "Revisa los datos del formulario.";
  return aErrorApp(e).message;
}

async function ipHuella(): Promise<string> {
  const h = await headers();
  const ip = h.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "local";
  return hmacHex(ip, "ip").slice(0, 32);
}

// ─── Sesión del personal ────────────────────────────────────────────────────
export async function iniciarSesion(form: FormData) {
  const supabase = await clienteSupabaseServidor();
  if (!supabase) volver("/admin/login", "error", "Supabase no está configurado.");
  try {
    await limitar(`login:${await ipHuella()}`, 10, 600);
  } catch (e) {
    volver("/admin/login", "error", mensajeDe(e));
  }
  const email = texto(form, "email");
  const password = texto(form, "password");
  const { data, error } = await supabase!.auth.signInWithPassword({ email, password });
  if (error || !data.user) volver("/admin/login", "error", "Correo o contraseña incorrectos.");
  const actor = await actorPorUsuario(data.user!.id);
  if (!actor) {
    await supabase!.auth.signOut();
    volver("/admin/login", "error", "Tu usuario no tiene un perfil activo del personal. Pide acceso al administrador.");
  }
  redirect("/admin");
}

export async function cerrarSesion() {
  const supabase = await clienteSupabaseServidor();
  await supabase?.auth.signOut();
  redirect("/admin/login");
}

export async function pedirRecuperacion(form: FormData) {
  const supabase = await clienteSupabaseServidor();
  if (!supabase) volver("/admin/recuperar", "error", "Supabase no está configurado.");
  try {
    await limitar(`recuperar:${await ipHuella()}`, 5, 900);
  } catch (e) {
    volver("/admin/recuperar", "error", mensajeDe(e));
  }
  const email = texto(form, "email");
  // Respuesta idéntica exista o no la cuenta.
  await supabase!.auth.resetPasswordForEmail(email, {
    redirectTo: `${appUrl().origin}/auth/confirm?next=/admin/restablecer`,
  });
  volver("/admin/recuperar", "ok", "Si el correo está registrado, recibirás un enlace para crear una nueva contraseña.");
}

export async function restablecerClave(form: FormData) {
  const supabase = await clienteSupabaseServidor();
  if (!supabase) volver("/admin/login", "error", "Supabase no está configurado.");
  const clave = texto(form, "password");
  if (clave.length < 10 || clave !== texto(form, "confirmar")) {
    volver("/admin/restablecer", "error", "La contraseña debe tener 10+ caracteres y coincidir.");
  }
  const { error } = await supabase!.auth.updateUser({ password: clave });
  if (error) volver("/admin/restablecer", "error", "El enlace venció. Pide uno nuevo.");
  redirect("/admin?ok=Contraseña%20actualizada");
}

// ─── Agenda ─────────────────────────────────────────────────────────────────
export async function accionCita(form: FormData) {
  const regreso = texto(form, "regreso") || "/admin/agenda";
  const destino = regreso.startsWith("/admin") ? regreso : "/admin/agenda";
  try {
    const actor = await requerirActor();
    const citaId = texto(form, "citaId");
    await verificarAccesoCita(actor, citaId);
    const accion = texto(form, "accion");
    const autor = { actor: "personal" as const, actorId: actor.perfilId };
    if (accion === "cancelar") await cancelarCita(citaId, autor, { versionEsperada: Number(texto(form, "version")) });
    else if (accion === "atendida" || accion === "no_asistio") await registrarEstado(citaId, accion, autor);
    else throw new ErrorApp("datos_invalidos", 422, "Acción desconocida.");
    await procesarCola({ citaId, presupuestoMs: 6000 }).catch(() => undefined);
    revalidatePath("/admin", "layout");
  } catch (e) {
    volver(destino, "error", mensajeDe(e));
  }
  volver(destino, "ok", "Cita actualizada.");
}

export async function reprogramarDesdePanel(form: FormData) {
  const citaId = texto(form, "citaId");
  const ruta = `/admin/agenda/${citaId}`;
  try {
    const actor = await requerirActor();
    await verificarAccesoCita(actor, citaId);
    const h = leerHueco(form);
    await reprogramarCita(
      citaId,
      {
        horarioId: h.horarioId,
        inicio: new Date(h.inicio),
        precioEsperado: texto(form, "tarifaAceptada") || h.precio,
        versionEsperada: Number(texto(form, "version")),
      },
      { actor: "personal", actorId: actor.perfilId },
    );
    await procesarCola({ citaId, presupuestoMs: 6000 }).catch(() => undefined);
    revalidatePath("/admin", "layout");
  } catch (e) {
    if (e instanceof ErrorApp && e.codigo === "tarifa_cambiada") {
      const u = new URLSearchParams({ fecha: texto(form, "fecha"), tarifa: String(e.extra.precio) });
      redirect(`${ruta}?${u}`);
    }
    volver(ruta, "error", mensajeDe(e));
  }
  const cita = await obtenerCita(citaId);
  volver("/admin/agenda", "ok", cita?.whatsapp ? "Cita movida. Se pidió una nueva confirmación por WhatsApp." : "Cita movida.");
}

export async function crearCitaDesdePanel(form: FormData) {
  let id = "";
  try {
    const actor = await requerirActor();
    const h = leerHueco(form);
    const clienteId = texto(form, "clienteId");
    id = await crearCitaLocal(actor, {
      barberoId: texto(form, "barberoId"),
      servicioId: texto(form, "servicioId"),
      horarioId: h.horarioId,
      inicio: h.inicio,
      precioEsperado: h.precio,
      clienteId: clienteId && clienteId !== "nuevo" ? clienteId : undefined,
      nombre: clienteId && clienteId !== "nuevo" ? undefined : opcional(form, "nombre"),
      telefono: clienteId && clienteId !== "nuevo" ? undefined : opcional(form, "telefono"),
    });
    await procesarCola({ citaId: id, presupuestoMs: 6000 }).catch(() => undefined);
    revalidatePath("/admin", "layout");
  } catch (e) {
    const q = new URLSearchParams({
      sede: texto(form, "sedeId"),
      barbero: texto(form, "barberoId"),
      servicio: texto(form, "servicioId"),
      fecha: texto(form, "fecha"),
    });
    volver(`/admin/agenda/nueva?${q}`, "error", mensajeDe(e));
  }
  volver("/admin/agenda", "ok", `Cita N.° ${id} creada.`);
}

// ─── Catálogo ───────────────────────────────────────────────────────────────
const TIPOS_IMAGEN: { tipo: string; ext: string; firma: (b: Buffer) => boolean }[] = [
  { tipo: "image/jpeg", ext: "jpg", firma: (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
  { tipo: "image/png", ext: "png", firma: (b) => b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) },
  { tipo: "image/webp", ext: "webp", firma: (b) => b.subarray(0, 4).toString("latin1") === "RIFF" && b.subarray(8, 12).toString("latin1") === "WEBP" },
];

/** Valida peso y tipo REAL (bytes iniciales) y sube al bucket público «catalogo». */
async function subirImagen(archivo: FormDataEntryValue | null, carpeta: "barberos" | "servicios"): Promise<string | undefined> {
  if (!(archivo instanceof File) || archivo.size === 0) return undefined;
  if (archivo.size > 2 * 1024 * 1024) throw new ErrorApp("datos_invalidos", 413, "La imagen supera 2 MB.");
  const bytes = Buffer.from(await archivo.arrayBuffer());
  const tipo = TIPOS_IMAGEN.find((t) => t.firma(bytes));
  if (!tipo) throw new ErrorApp("datos_invalidos", 415, "Solo se aceptan imágenes JPG, PNG o WebP.");
  const supabase = await clienteSupabaseServidor();
  if (!supabase) throw new ErrorApp("configuracion", 503, "Supabase Storage no está configurado.");
  const ruta = `${carpeta}/${Date.now()}-${randomBytes(6).toString("hex")}.${tipo.ext}`;
  // Se sube con la sesión del administrador: la política de Storage exige rol admin.
  const { error } = await supabase.storage.from("catalogo").upload(ruta, bytes, { contentType: tipo.tipo, upsert: false });
  if (error) throw new ErrorApp("prohibido", 403, "Storage rechazó la imagen (revisa las políticas del bucket).");
  return supabase.storage.from("catalogo").getPublicUrl(ruta).data.publicUrl;
}

export async function accionSede(form: FormData) {
  try {
    const actor = await requerirActor(["admin"]);
    await guardarSede(actor, {
      id: opcional(form, "id"),
      nombre: texto(form, "nombre"),
      direccion: texto(form, "direccion"),
      zona: texto(form, "zona") || "America/Lima",
      telefono: opcional(form, "telefono"),
      mapaUrl: texto(form, "mapaUrl"),
      activa: form.get("activa") === "on",
    });
    revalidatePath("/", "layout");
  } catch (e) {
    volver("/admin/sedes", "error", mensajeDe(e));
  }
  volver("/admin/sedes", "ok", "Sede guardada.");
}

export async function accionBarbero(form: FormData) {
  try {
    const actor = await requerirActor(["admin"]);
    const foto = form.get("quitarFoto") === "on" ? null : await subirImagen(form.get("foto"), "barberos");
    await guardarBarbero(
      actor,
      {
        id: opcional(form, "id"),
        sedeId: texto(form, "sedeId"),
        nombre: texto(form, "nombre"),
        especialidad: opcional(form, "especialidad"),
        activo: form.get("activo") === "on",
      },
      foto,
    );
    revalidatePath("/", "layout");
  } catch (e) {
    volver("/admin/barberos", "error", mensajeDe(e));
  }
  volver("/admin/barberos", "ok", "Barbero guardado.");
}

export async function accionServicio(form: FormData) {
  try {
    const actor = await requerirActor(["admin"]);
    const imagen = form.get("quitarImagen") === "on" ? null : await subirImagen(form.get("imagen"), "servicios");
    await guardarServicio(
      actor,
      { id: opcional(form, "id"), nombre: texto(form, "nombre"), descripcion: opcional(form, "descripcion"), activo: form.get("activo") === "on" },
      imagen,
    );
    revalidatePath("/", "layout");
  } catch (e) {
    volver("/admin/servicios", "error", mensajeDe(e));
  }
  volver("/admin/servicios", "ok", "Servicio guardado.");
}

export async function accionOferta(form: FormData) {
  try {
    const actor = await requerirActor(["admin"]);
    await guardarOferta(actor, {
      barberoId: texto(form, "barberoId"),
      servicioId: texto(form, "servicioId"),
      precio: texto(form, "precio").replace(",", "."),
      duracion: Number(texto(form, "duracion")),
      activo: form.get("activo") === "on",
    });
    revalidatePath("/", "layout");
  } catch (e) {
    volver("/admin/barberos", "error", mensajeDe(e));
  }
  volver("/admin/barberos", "ok", "Oferta guardada. Las citas existentes conservan su precio.");
}

function datosTurnos(form: FormData) {
  const tramos = [1, 2, 3]
    .map((i) => ({ desde: texto(form, `desde${i}`), hasta: texto(form, `hasta${i}`) }))
    .filter((t) => t.desde && t.hasta);
  return {
    barberoId: texto(form, "barberoId"),
    desde: texto(form, "fechaDesde"),
    hasta: texto(form, "fechaHasta"),
    dias: form.getAll("dias").map((d) => Number(d)),
    tramos,
  };
}

export async function accionTurnos(form: FormData) {
  const d = datosTurnos(form);
  const q = new URLSearchParams({
    barbero: d.barberoId,
    fechaDesde: d.desde,
    fechaHasta: d.hasta,
    dias: d.dias.join(","),
    tramos: d.tramos.map((t) => `${t.desde}-${t.hasta}`).join(","),
  });
  if (texto(form, "modo") !== "generar") redirect(`/admin/horarios?${q}&vista=previa`);
  let creados = 0;
  try {
    const actor = await requerirActor(["admin"]);
    creados = (await generarTurnos(actor, d, true)).creados;
    revalidatePath("/admin", "layout");
  } catch (e) {
    volver(`/admin/horarios?${q}`, "error", mensajeDe(e));
  }
  volver("/admin/horarios", "ok", `${creados} turnos creados. Los que se cruzaban se omitieron.`);
}

export async function accionEliminarTurno(form: FormData) {
  try {
    const actor = await requerirActor(["admin"]);
    await eliminarTurno(actor, texto(form, "horarioId"));
    revalidatePath("/admin", "layout");
  } catch (e) {
    volver("/admin/horarios", "error", mensajeDe(e));
  }
  volver("/admin/horarios", "ok", "Turno eliminado.");
}

// ─── Mensajes ───────────────────────────────────────────────────────────────
export async function accionMensaje(form: FormData) {
  try {
    const actor = await requerirActor(["admin"]);
    const accion = texto(form, "accion");
    if (accion === "procesar") {
      const r = await procesarCola({ presupuestoMs: 20000, limite: 25 });
      revalidatePath("/admin", "layout");
      volver("/admin/mensajes", "ok", `Modo ${r.modo}: ${r.enviados} enviados, ${r.reintentos} reprogramados, ${r.fallidos} fallidos.`);
    }
    if (accion === "ayuda") {
      await atenderAyuda(actor, texto(form, "whatsapp"));
    } else if (accion === "reintentar") {
      await reintentarMensaje(actor, texto(form, "tabla"), texto(form, "id"));
      await procesarCola({ presupuestoMs: 8000 });
    } else if (accion === "salio" || accion === "no_salio") {
      await conciliarMensaje(actor, texto(form, "tabla"), texto(form, "id"), accion);
    }
    revalidatePath("/admin", "layout");
  } catch (e) {
    volver("/admin/mensajes", "error", mensajeDe(e));
  }
  volver("/admin/mensajes", "ok", "Listo.");
}
