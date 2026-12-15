import { execFileSync } from "node:child_process";
import { NextRequest } from "next/server";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { admin, cliente, datosReserva, enlace, fechaLima, idsDemo, instante, jornada, type IdsDemo } from "../soporte/ayudas";
import { URL_ADMIN } from "../soporte/config";
import { db } from "@/lib/server/db";
import { canjearToken, leerSesionPorId } from "@/lib/server/sesion";
import { crearReserva } from "@/lib/server/reservas";
import { actorPorUsuario, verificarAccesoCita, type Actor } from "@/lib/server/personal";
import { buscarClientes, generarTurnos, guardarOferta, historialCliente, listarAgenda } from "@/lib/server/admin";
import { proxy } from "@/proxy";

let ids: IdsDemo;
let citaBrayan: string;
let clienteBrayan: string;
let mateo: Actor;
const fecha = fechaLima(40);

beforeAll(async () => {
  ids = await idsDemo();
  const [manana] = await jornada(ids.barbero.Brayan, fecha);
  const c = await cliente("Cliente De Brayan");
  clienteBrayan = c.id;
  const s = (await leerSesionPorId((await canjearToken(await enlace(c.id))).sesionId))!;
  citaBrayan = (
    await crearReserva(s, datosReserva(ids, { barberoId: ids.barbero.Brayan, servicioId: ids.servicio.Degradado, horarioId: manana, inicio: instante(fecha, "09:00"), precio: "25.00", duracion: 45 }))
  ).citaId;
  // Perfil del barbero Mateo vinculado a un usuario de Auth (aquí, un uuid local).
  const uid = crypto.randomUUID();
  await admin()`INSERT INTO barberia.perfiles (auth_user_id, nombre, rol, barbero_id) VALUES (${uid}, 'Mateo', 'barbero', ${ids.barbero.Mateo})`;
  mateo = (await actorPorUsuario(uid))!;
});

describe("personal sin permiso", () => {
  it("un barbero no ve citas ni clientes de otro barbero", async () => {
    expect(mateo.rol).toBe("barbero");
    const agenda = await listarAgenda(mateo, { vista: "dia", fecha, barbero: ids.barbero.Brayan }, fecha);
    expect(agenda).toHaveLength(0);
    await expect(verificarAccesoCita(mateo, citaBrayan)).rejects.toMatchObject({ estado: 403 });
    expect(await historialCliente(mateo, clienteBrayan)).toBeNull();
    expect((await buscarClientes(mateo, "Cliente De Brayan")).length).toBe(0);
  });

  it("un barbero no modifica catálogo ni horarios", async () => {
    await expect(guardarOferta(mateo, { barberoId: ids.barbero.Mateo, servicioId: ids.servicio["Corte clásico"], precio: "1.00", duracion: 30, activo: true })).rejects.toMatchObject({ estado: 403 });
    await expect(
      generarTurnos(mateo, { barberoId: ids.barbero.Mateo, desde: fecha, hasta: fecha, dias: [1, 2, 3, 4, 5, 6, 7], tramos: [{ desde: "09:00", hasta: "10:00" }] }, true),
    ).rejects.toMatchObject({ estado: 403 });
  });

  it("un perfil desactivado o inexistente no obtiene acceso", async () => {
    expect(await actorPorUsuario(crypto.randomUUID())).toBeNull();
    expect(await actorPorUsuario("no-es-uuid")).toBeNull();
    await admin()`UPDATE barberia.perfiles SET activo = false WHERE auth_user_id = ${mateo.authUserId}::uuid`;
    expect(await actorPorUsuario(mateo.authUserId)).toBeNull();
  });
});

describe("rol de aplicación davila_app (no administrador)", () => {
  it("no puede borrar citas, cambiar el esquema ni leer otros esquemas", async () => {
    const sql = db();
    const [{ usuario }] = (await sql<{ usuario: string }[]>`SELECT current_user AS usuario`) as unknown as [{ usuario: string }];
    expect(usuario).toBe("davila_app");
    await expect(sql`DELETE FROM barberia.citas WHERE id = ${citaBrayan}`).rejects.toThrow(/permission denied/);
    await expect(sql`TRUNCATE barberia.eventos_whatsapp`).rejects.toThrow(/permission denied/);
    await expect(sql.unsafe("CREATE TABLE barberia.x (id int)")).rejects.toThrow(/permission denied/);
    await expect(sql.unsafe("ALTER TABLE barberia.citas DISABLE TRIGGER ALL")).rejects.toThrow(/must be owner|permission denied/);
    await expect(sql`UPDATE barberia.ajustes SET valor = 'produccion'`).rejects.toThrow(/permission denied/);
    await expect(sql`SELECT * FROM davila_meta.migraciones`).rejects.toThrow(/permission denied/);
  });
});

describe("acceso anónimo y simulador", () => {
  const original = { ...process.env };
  afterEach(() => {
    process.env.VERCEL_ENV = original.VERCEL_ENV;
    process.env.WHATSAPP_MODE = original.WHATSAPP_MODE;
  });

  it("/admin redirige al inicio de sesión sin usuario", async () => {
    const r = await proxy(new NextRequest("http://localhost:3000/admin/agenda"));
    expect(r.status).toBe(307);
    expect(new URL(r.headers.get("location")!).pathname).toBe("/admin/login");
    const login = await proxy(new NextRequest("http://localhost:3000/admin/login"));
    expect(login.headers.get("location")).toBeNull();
  });

  it("el simulador responde 404 en producción o fuera del modo simulator", async () => {
    process.env.WHATSAPP_MODE = "simulator";
    process.env.VERCEL_ENV = "preview";
    expect((await proxy(new NextRequest("http://localhost:3000/demo/chat"))).status).toBe(200);
    process.env.VERCEL_ENV = "production";
    expect((await proxy(new NextRequest("http://localhost:3000/demo/chat"))).status).toBe(404);
    expect((await proxy(new NextRequest("http://localhost:3000/api/demo/chat?numero=%2B51900000001"))).status).toBe(404);
    process.env.VERCEL_ENV = "";
    process.env.WHATSAPP_MODE = "cloud";
    expect((await proxy(new NextRequest("http://localhost:3000/demo/chat"))).status).toBe(404);
  });

  it("los datos de demostración se niegan a cargarse en producción", () => {
    const correr = (extra: Record<string, string>) =>
      execFileSync(process.execPath, ["--import", "tsx", "scripts/seed-demo.ts"], {
        env: { ...process.env, DATABASE_ADMIN_URL: URL_ADMIN, ...extra },
        stdio: "pipe",
      });
    expect(() => correr({ VERCEL_ENV: "production" })).toThrow();
  });

  it("una base marcada como producción rechaza la demo y no vuelve a «pruebas»", async () => {
    // Se usa una base aparte para no alterar la de pruebas.
    const servidor = new URL(URL_ADMIN);
    servidor.pathname = "/postgres";
    const { default: postgres } = await import("postgres");
    const s = postgres(servidor.toString(), { max: 1, onnotice: () => {} });
    await s.unsafe("DROP DATABASE IF EXISTS davila_test_prod WITH (FORCE)");
    await s.unsafe("CREATE DATABASE davila_test_prod");
    await s.end();
    const url = new URL(URL_ADMIN);
    url.pathname = "/davila_test_prod";
    const env = { ...process.env, DATABASE_ADMIN_URL: url.toString(), VERCEL_ENV: "" };
    const correr = (...a: string[]) => execFileSync(process.execPath, ["--import", "tsx", ...a], { env, stdio: "pipe" });
    correr("scripts/migrar.ts");
    correr("scripts/marcar-entorno.ts", "produccion");
    expect(() => correr("scripts/seed-demo.ts")).toThrow();
    expect(() => correr("scripts/marcar-entorno.ts", "pruebas")).toThrow();
    const s2 = postgres(servidor.toString(), { max: 1, onnotice: () => {} });
    await s2.unsafe("DROP DATABASE IF EXISTS davila_test_prod WITH (FORCE)");
    await s2.end();
  }, 60000);
});
