import { beforeAll, describe, expect, it } from "vitest";
import { admin, cliente, datosReserva, enlace, fechaLima, idsDemo, instante, jornada, type IdsDemo } from "../soporte/ayudas";
import { canjearToken, leerSesionPorId } from "@/lib/server/sesion";
import { crearReserva } from "@/lib/server/reservas";
import { cancelarCita, registrarEstado, reprogramarCita } from "@/lib/server/gestion";
import { huecosDelDia } from "@/lib/server/disponibilidad";
import { guardarOferta } from "@/lib/server/admin";
import type { Actor } from "@/lib/server/personal";

let ids: IdsDemo;
let fecha: string;
let manana: string;
let tarde: string;
beforeAll(async () => {
  ids = await idsDemo();
  fecha = fechaLima(35);
  [manana, tarde] = await jornada(ids.barbero.Brayan, fecha);
});
const personal = { actor: "personal" as const, actorId: "0" };
const adminActor: Actor = { perfilId: "0", authUserId: "00000000-0000-0000-0000-000000000000", nombre: "Admin", rol: "admin", barberoId: null };

async function reservar(hhmm: string, servicio: "Corte clásico" | "Degradado" = "Corte clásico", precio = "20.00", duracion = 30) {
  const c = await cliente();
  const token = await enlace(c.id);
  const s = (await leerSesionPorId((await canjearToken(token)).sesionId))!;
  const horarioId = hhmm < "13:00" ? manana : tarde;
  const r = await crearReserva(s, datosReserva(ids, { barberoId: ids.barbero.Brayan, servicioId: ids.servicio[servicio], horarioId, inicio: instante(fecha, hhmm), precio, duracion }));
  return { citaId: r.citaId, clienteId: c.id };
}
async function libre(hhmm: string) {
  const h = await huecosDelDia({ sedeId: ids.sede, servicioId: ids.servicio["Corte clásico"], barberoId: ids.barbero.Brayan }, fecha);
  return h.find((x) => x.inicio === instante(fecha, hhmm).toISOString())?.libre ?? false;
}
async function cita(id: string) {
  const [c] = await admin()<{ estado: string; inicio: Date; version: number; precio: string }[]>`
    SELECT estado, inicio, version, precio_acordado::text AS precio FROM barberia.citas WHERE id = ${id}`;
  return c!;
}

describe("cancelar y reprogramar", () => {
  it("cancelar libera el intervalo y avisa por WhatsApp", async () => {
    const { citaId } = await reservar("09:00");
    expect(await libre("09:00")).toBe(false);
    await cancelarCita(citaId, personal);
    expect((await cita(citaId)).estado).toBe("cancelada");
    expect(await libre("09:00")).toBe(true);
    const avisos = await admin()`SELECT 1 FROM barberia.mensajes_whatsapp WHERE cita_id = ${citaId} AND tipo = 'cancelacion'`;
    expect(avisos).toHaveLength(1);
    // Una cita cancelada no vuelve a activarse.
    await expect(admin()`UPDATE barberia.citas SET estado = 'agendada' WHERE id = ${citaId}`).rejects.toThrow();
    await expect(cancelarCita(citaId, personal)).rejects.toMatchObject({ codigo: "estado_invalido" });
  });

  it("una reprogramación fallida conserva la cita original", async () => {
    const a = await reservar("10:00");
    await reservar("10:30");
    const original = await cita(a.citaId);
    await expect(
      reprogramarCita(a.citaId, { horarioId: manana, inicio: instante(fecha, "10:30"), precioEsperado: "20.00", versionEsperada: 1 }, personal),
    ).rejects.toMatchObject({ estado: 409 });
    await expect(
      reprogramarCita(a.citaId, { horarioId: manana, inicio: instante(fecha, "12:45"), precioEsperado: "20.00", versionEsperada: 1 }, personal),
    ).rejects.toMatchObject({ codigo: "hora_invalida" });
    // Versión desactualizada (otra pestaña ya la movió).
    await expect(
      reprogramarCita(a.citaId, { horarioId: tarde, inicio: instante(fecha, "15:00"), precioEsperado: "20.00", versionEsperada: 7 }, personal),
    ).rejects.toMatchObject({ codigo: "conflicto" });
    expect(await cita(a.citaId)).toEqual(original);
  });

  it("reprogramar mueve la cita, sube la versión y pide nueva confirmación", async () => {
    const { citaId } = await reservar("11:00");
    const r = await reprogramarCita(citaId, { horarioId: tarde, inicio: instante(fecha, "16:00"), precioEsperado: "20.00", versionEsperada: 1 }, personal);
    expect(r.version).toBe(2);
    const c = await cita(citaId);
    expect(c.inicio.toISOString()).toBe(instante(fecha, "16:00").toISOString());
    expect(c.estado).toBe("agendada");
    expect(await libre("11:00")).toBe(true);
    const cambios = await admin()`SELECT 1 FROM barberia.mensajes_whatsapp WHERE cita_id = ${citaId} AND tipo = 'cambio' AND version_cita = 2`;
    expect(cambios).toHaveLength(1);
  });

  it("un cambio de catálogo no altera precios históricos y exige aceptar la nueva tarifa", async () => {
    const { citaId } = await reservar("12:00");
    await guardarOferta(adminActor, { barberoId: ids.barbero.Brayan, servicioId: ids.servicio["Corte clásico"], precio: "22.00", duracion: 30, activo: true });
    try {
      expect((await cita(citaId)).precio).toBe("20.00");
      await expect(
        reprogramarCita(citaId, { horarioId: tarde, inicio: instante(fecha, "17:00"), precioEsperado: "20.00", versionEsperada: 1 }, personal),
      ).rejects.toMatchObject({ codigo: "tarifa_cambiada", extra: { precio: "22.00" } });
      expect((await cita(citaId)).inicio.toISOString()).toBe(instante(fecha, "12:00").toISOString());
    } finally {
      await guardarOferta(adminActor, { barberoId: ids.barbero.Brayan, servicioId: ids.servicio["Corte clásico"], precio: "20.00", duracion: 30, activo: true });
    }
  });

  it("asistencia solo después de la hora de inicio", async () => {
    const { citaId } = await reservar("14:00");
    await expect(registrarEstado(citaId, "atendida", personal)).rejects.toMatchObject({ estado: 409 });
    expect((await cita(citaId)).estado).toBe("agendada");
  });

  it("un enlace de gestión solo sirve una vez", async () => {
    const { citaId, clienteId } = await reservar("15:00");
    const token = await enlace(clienteId, { alcance: "gestion", citaId });
    const s = (await leerSesionPorId((await canjearToken(token)).sesionId))!;
    expect(s.alcance).toBe("gestion");
    await reprogramarCita(citaId, { horarioId: tarde, inicio: instante(fecha, "18:00"), precioEsperado: "20.00", versionEsperada: 1 }, { actor: "cliente", actorId: clienteId }, { enlaceId: s.enlaceId });
    await expect(cancelarCita(citaId, { actor: "cliente", actorId: clienteId }, { enlaceId: s.enlaceId })).rejects.toMatchObject({ codigo: "enlace_invalido" });
    expect((await cita(citaId)).estado).toBe("agendada");
  });
});
