import { beforeAll, describe, expect, it } from "vitest";
import { admin, cliente, datosReserva, enlace, fechaLima, idsDemo, instante, jornada, type IdsDemo } from "../soporte/ayudas";
import { canjearToken, leerSesionPorId, type SesionReserva } from "@/lib/server/sesion";
import { crearReserva } from "@/lib/server/reservas";
import { huecosDelDia } from "@/lib/server/disponibilidad";
import { ErrorApp } from "@/lib/server/errores";

let ids: IdsDemo;
beforeAll(async () => {
  ids = await idsDemo();
});

async function nuevaSesion(nombre = "Andrés"): Promise<{ sesion: SesionReserva; token: string; clienteId: string }> {
  const c = await cliente(nombre);
  const token = await enlace(c.id);
  const { sesionId } = await canjearToken(token);
  const sesion = (await leerSesionPorId(sesionId))!;
  return { sesion, token, clienteId: c.id };
}

async function error(p: Promise<unknown>): Promise<ErrorApp> {
  try {
    await p;
  } catch (e) {
    if (e instanceof ErrorApp) return e;
    throw e;
  }
  throw new Error("Se esperaba un error");
}

async function citasDe(clienteId: string) {
  return admin()<{ id: string; precio: string; estado: string }[]>`
    SELECT id::text, precio_acordado::text AS precio, estado FROM barberia.citas WHERE cliente_id = ${clienteId}`;
}

describe("reserva concurrente", () => {
  it("dos clientes por la misma hora: solo uno la obtiene y el otro recibe 409", async () => {
    const fecha = fechaLima(20);
    const [manana] = await jornada(ids.barbero.Mateo, fecha);
    const h = { barberoId: ids.barbero.Mateo, servicioId: ids.servicio["Corte clásico"], horarioId: manana, inicio: instante(fecha, "10:00"), precio: "15.00", duracion: 30 };
    const a = await nuevaSesion("Ana");
    const b = await nuevaSesion("Beto");
    const resultados = await Promise.allSettled([crearReserva(a.sesion, datosReserva(ids, h)), crearReserva(b.sesion, datosReserva(ids, h))]);
    const ok = resultados.filter((r) => r.status === "fulfilled");
    const ko = resultados.filter((r): r is PromiseRejectedResult => r.status === "rejected");
    expect(ok).toHaveLength(1);
    expect(ko).toHaveLength(1);
    expect(ko[0]!.reason).toBeInstanceOf(ErrorApp);
    expect((ko[0]!.reason as ErrorApp).estado).toBe(409);
    const [{ n }] = (await admin()<{ n: number }[]>`
      SELECT count(*)::int AS n FROM barberia.citas WHERE barbero_id = ${ids.barbero.Mateo} AND inicio = ${h.inicio} AND estado <> 'cancelada'`) as unknown as [{ n: number }];
    expect(n).toBe(1);
    // El enlace del perdedor sigue sin usar: puede elegir otra hora.
    const [perdedor] = await admin()<{ usado: Date | null }[]>`
      SELECT e.usado_en AS usado FROM barberia.enlaces_reserva e JOIN barberia.sesiones_reserva s ON s.enlace_id = e.id
      WHERE s.id = ${(ok[0] === resultados[0] ? b : a).sesion.id}`;
    expect(perdedor!.usado).toBeNull();
  });

  it("dos barberos pueden atender a la misma hora", async () => {
    const fecha = fechaLima(21);
    const [mBrayan] = await jornada(ids.barbero.Brayan, fecha);
    const [mMateo] = await jornada(ids.barbero.Mateo, fecha);
    const inicio = instante(fecha, "11:00");
    const a = await nuevaSesion();
    const b = await nuevaSesion();
    await crearReserva(a.sesion, datosReserva(ids, { barberoId: ids.barbero.Brayan, servicioId: ids.servicio["Corte clásico"], horarioId: mBrayan, inicio, precio: "20.00", duracion: 30 }));
    await crearReserva(b.sesion, datosReserva(ids, { barberoId: ids.barbero.Mateo, servicioId: ids.servicio["Corte clásico"], horarioId: mMateo, inicio, precio: "15.00", duracion: 30 }));
    expect(await citasDe(a.clienteId)).toHaveLength(1);
    expect(await citasDe(b.clienteId)).toHaveLength(1);
  });
});

describe("cuadrícula, refrigerio y fin de turno", () => {
  it("un servicio de 60 min no cruza el refrigerio ni el cierre", async () => {
    const fecha = fechaLima(22);
    await jornada(ids.barbero.Brayan, fecha);
    const huecos = await huecosDelDia({ sedeId: ids.sede, servicioId: ids.servicio["Corte y barba"], barberoId: ids.barbero.Brayan }, fecha);
    const horas = huecos.filter((h) => h.libre).map((h) => new Date(h.inicio).getTime());
    const hh = (t: string) => instante(fecha, t).getTime();
    expect(horas).toContain(hh("09:00"));
    expect(horas).toContain(hh("12:00")); // termina 13:00 justo
    expect(horas).not.toContain(hh("12:30")); // cruzaría el refrigerio
    expect(horas).not.toContain(hh("13:00"));
    expect(horas).toContain(hh("14:00"));
    expect(horas).toContain(hh("18:00")); // termina 19:00 justo
    expect(horas).not.toContain(hh("18:30")); // pasaría del cierre
    expect(huecos.every((h) => h.precio === null || h.precio === "35.00")).toBe(true);
  });

  it("rechaza una hora que cruza el refrigerio aunque la envíe el navegador", async () => {
    const fecha = fechaLima(23);
    const [manana] = await jornada(ids.barbero.Brayan, fecha);
    const s = await nuevaSesion();
    const e = await error(
      crearReserva(s.sesion, datosReserva(ids, { barberoId: ids.barbero.Brayan, servicioId: ids.servicio["Corte y barba"], horarioId: manana, inicio: instante(fecha, "12:30"), precio: "35.00", duracion: 60 })),
    );
    expect(e.codigo).toBe("hora_invalida");
    expect(await citasDe(s.clienteId)).toHaveLength(0);
  });
});

describe("validaciones del servidor", () => {
  let fecha: string;
  let manana: string;
  beforeAll(async () => {
    fecha = fechaLima(24);
    [manana] = await jornada(ids.barbero.Brayan, fecha);
  });
  const base = () => ({ barberoId: ids.barbero.Brayan, servicioId: ids.servicio.Degradado, horarioId: manana, inicio: instante(fecha, "09:00"), precio: "25.00", duracion: 45 });

  it("rechaza un inicio fuera de la cuadrícula de 30 minutos", async () => {
    const s = await nuevaSesion();
    const e = await error(crearReserva(s.sesion, datosReserva(ids, { ...base(), inicio: instante(fecha, "09:15") })));
    expect(e.codigo).toBe("hora_invalida");
  });

  it("rechaza un precio modificado en el navegador", async () => {
    const s = await nuevaSesion();
    const e = await error(crearReserva(s.sesion, datosReserva(ids, { ...base(), precio: "1.00" })));
    expect(e.codigo).toBe("tarifa_cambiada");
    expect(e.extra).toMatchObject({ precio: "25.00" });
    const e2 = await error(crearReserva(s.sesion, datosReserva(ids, { ...base(), duracion: 10 })));
    expect(e2.codigo).toBe("tarifa_cambiada");
  });

  it("rechaza una oferta que no existe o está inactiva", async () => {
    const s = await nuevaSesion();
    const e = await error(crearReserva(s.sesion, datosReserva(ids, { ...base(), barberoId: ids.barbero.Mateo })));
    expect(e.codigo).toBe("oferta_inactiva");
    await admin()`UPDATE barberia.barbero_servicio SET activo = false WHERE barbero_id = ${ids.barbero.Brayan} AND servicio_id = ${ids.servicio.Degradado}`;
    try {
      const e2 = await error(crearReserva(s.sesion, datosReserva(ids, base())));
      expect(e2.codigo).toBe("oferta_inactiva");
    } finally {
      await admin()`UPDATE barberia.barbero_servicio SET activo = true WHERE barbero_id = ${ids.barbero.Brayan} AND servicio_id = ${ids.servicio.Degradado}`;
    }
  });

  it("rechaza una fecha pasada", async () => {
    const ayer = fechaLima(-1);
    const [h] = await admin()<{ id: string }[]>`
      INSERT INTO barberia.horarios (barbero_id, inicio, fin)
      VALUES (${ids.barbero.Carlos}, ${instante(ayer, "09:00")}, ${instante(ayer, "10:00")}) RETURNING id::text`;
    const s = await nuevaSesion();
    const e = await error(
      crearReserva(s.sesion, datosReserva(ids, { barberoId: ids.barbero.Carlos, servicioId: ids.servicio["Perfilado de barba"], horarioId: h!.id, inicio: instante(ayer, "09:00"), precio: "15.00", duracion: 20 })),
    );
    expect(e.codigo).toBe("hora_invalida");
  });
});

describe("enlaces y reintentos", () => {
  let fecha: string;
  let manana: string;
  beforeAll(async () => {
    fecha = fechaLima(25);
    [manana] = await jornada(ids.barbero.Mateo, fecha);
  });
  const hueco = (hhmm: string) => ({ barberoId: ids.barbero.Mateo, servicioId: ids.servicio["Corte clásico"], horarioId: manana, inicio: instante(fecha, hhmm), precio: "15.00", duracion: 30 });

  it("un enlace alterado o inexistente no abre sesión", async () => {
    await expect(canjearToken("x".repeat(43))).rejects.toMatchObject({ codigo: "enlace_invalido" });
    await expect(canjearToken("no-es-token")).rejects.toMatchObject({ codigo: "enlace_invalido" });
  });

  it("un enlace vencido no permite reservar", async () => {
    const c = await cliente();
    const token = await enlace(c.id, { venceMin: 20 });
    const { sesionId } = await canjearToken(token);
    const sesion = (await leerSesionPorId(sesionId))!;
    await admin()`UPDATE barberia.enlaces_reserva SET vence_en = now() - interval '1 minute' WHERE id = ${sesion.enlaceId}`;
    const e = await error(crearReserva(sesion, datosReserva(ids, hueco("09:00"))));
    expect(e.codigo).toBe("sesion_vencida");
    await expect(canjearToken(token)).rejects.toMatchObject({ codigo: "sesion_vencida" });
    expect(await citasDe(c.id)).toHaveLength(0);
  });

  it("un reintento legítimo recupera la misma cita y un enlace usado no crea otra", async () => {
    const s = await nuevaSesion();
    const datos = datosReserva(ids, hueco("10:00"));
    const primera = await crearReserva(s.sesion, datos);
    expect(primera.repetida).toBe(false);
    // Doble clic / respuesta perdida: misma clave de idempotencia → misma cita.
    const segunda = await crearReserva(s.sesion, datos);
    expect(segunda).toEqual({ citaId: primera.citaId, repetida: true });
    // La misma clave con otros datos se rechaza.
    const e = await error(crearReserva(s.sesion, { ...datos, inicio: instante(fecha, "11:00").toISOString() }));
    expect(e.codigo).toBe("clave_reutilizada");
    // Otra solicitud con el enlace ya consumido no crea otra cita.
    const e2 = await error(crearReserva(s.sesion, datosReserva(ids, hueco("11:30"))));
    expect(e2.codigo).toBe("ya_reservado");
    // Volver a abrir el enlace usado muestra la cita, pero no permite reservar otra.
    const otra = await canjearToken(s.token);
    const s2 = (await leerSesionPorId(otra.sesionId))!;
    expect(s2.citaId).toBe(primera.citaId);
    const e3 = await error(crearReserva(s2, datosReserva(ids, hueco("12:00"))));
    expect(e3.codigo).toBe("ya_reservado");
    expect(await citasDe(s.clienteId)).toHaveLength(1);
  });

  it("si la reserva falla, el enlace no se consume", async () => {
    const s = await nuevaSesion();
    await error(crearReserva(s.sesion, datosReserva(ids, { ...hueco("12:00"), precio: "99.00" })));
    const [e] = await admin()<{ usado: Date | null }[]>`SELECT usado_en AS usado FROM barberia.enlaces_reserva WHERE id = ${s.sesion.enlaceId}`;
    expect(e!.usado).toBeNull();
    const ok = await crearReserva(s.sesion, datosReserva(ids, hueco("12:00")));
    expect(ok.repetida).toBe(false);
  });
});

describe("cualquier barbero", () => {
  it("elige al candidato con menos citas ese día y, a igualdad, el de menor id", async () => {
    const fecha = fechaLima(26);
    const [mBrayan] = await jornada(ids.barbero.Brayan, fecha);
    await jornada(ids.barbero.Mateo, fecha);
    const filtro = { sedeId: ids.sede, servicioId: ids.servicio["Corte clásico"], barberoId: null };
    const antes = (await huecosDelDia(filtro, fecha)).find((h) => h.inicio === instante(fecha, "15:00").toISOString())!;
    const menorId = [ids.barbero.Brayan, ids.barbero.Mateo].sort((a, b) => Number(a) - Number(b))[0];
    expect(antes.barberoId).toBe(menorId);
    // Con una cita para Brayan ese día, el candidato pasa a Mateo.
    const s = await nuevaSesion();
    await crearReserva(s.sesion, datosReserva(ids, { barberoId: ids.barbero.Brayan, servicioId: ids.servicio["Corte clásico"], horarioId: mBrayan, inicio: instante(fecha, "09:00"), precio: "20.00", duracion: 30 }));
    const despues = (await huecosDelDia(filtro, fecha)).find((h) => h.inicio === instante(fecha, "15:00").toISOString())!;
    expect(despues.barberoId).toBe(ids.barbero.Mateo);
    // La respuesta de disponibilidad no expone datos de otros clientes.
    expect(JSON.stringify(await huecosDelDia(filtro, fecha))).not.toMatch(/\+51|Andrés|cliente/);
  });
});
