import { randomUUID } from "node:crypto";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { admin, datosReserva, fechaLima, idsDemo, instante, jornada, type IdsDemo } from "../soporte/ayudas";
import { procesarNotificacion } from "@/lib/whatsapp/entrada";
import { procesarCola } from "@/lib/whatsapp/cola";
import { refConfirmar } from "@/lib/whatsapp/contenido";
import { canjearToken, leerSesionPorId } from "@/lib/server/sesion";
import { crearReserva } from "@/lib/server/reservas";
import { reprogramarCita } from "@/lib/server/gestion";
import { obtenerCita } from "@/lib/server/citas";
import { renderTarjeta } from "@/lib/whatsapp/tarjeta";

const PHONE_ID = "simulador";
let ids: IdsDemo;
beforeAll(async () => {
  ids = await idsDemo();
});

function numeroDemo(): string {
  return `+5190000${String(1000 + Math.floor(Math.random() * 9000))}`;
}

function lote(numero: string, mensaje: Record<string, unknown>, o: { phoneId?: string; nombre?: string } = {}) {
  return {
    object: "whatsapp_business_account",
    entry: [
      {
        changes: [
          {
            field: "messages",
            value: {
              metadata: { phone_number_id: o.phoneId ?? PHONE_ID },
              contacts: o.nombre ? [{ wa_id: numero.slice(1), profile: { name: o.nombre } }] : [],
              messages: [{ from: numero.slice(1), ...mensaje }],
            },
          },
        ],
      },
    ],
  };
}
const texto = (t: string, id = `wamid.${randomUUID()}`) => ({ id, type: "text", text: { body: t } });
const boton = (ref: string, titulo: string, id = `wamid.${randomUUID()}`) => ({
  id,
  type: "interactive",
  interactive: { type: "button_reply", button_reply: { id: ref, title: titulo } },
});

async function salientes(numero: string) {
  return admin()<{ contenido: Record<string, unknown> }[]>`
    SELECT contenido FROM barberia.simulador_mensajes WHERE whatsapp = ${numero} AND direccion = 'saliente' ORDER BY id`;
}
async function ultimo(numero: string) {
  const s = await salientes(numero);
  return s[s.length - 1]?.contenido ?? null;
}
async function enviarTodo() {
  await procesarCola({ limite: 200, presupuestoMs: 20000 });
}

describe("flujo completo con el simulador (sin credenciales de Meta)", () => {
  it("saludo → nombre → menú → enlace → reserva → Confirmado → tarjeta", async () => {
    const numero = numeroDemo();
    await procesarNotificacion(lote(numero, texto("Hola")), { phoneNumberId: PHONE_ID });
    await enviarTodo();
    expect(String((await ultimo(numero))?.texto)).toMatch(/cómo te llamas/);

    await procesarNotificacion(lote(numero, texto("andrés")), { phoneNumberId: PHONE_ID });
    await enviarTodo();
    const menu = await ultimo(numero);
    expect(menu?.tipo).toBe("botones");
    expect(String(menu?.texto)).toContain("Andrés");

    await procesarNotificacion(lote(numero, boton("menu:agendar", "Agendar cita")), { phoneNumberId: PHONE_ID });
    await enviarTodo();
    const enlace = await ultimo(numero);
    expect(enlace?.tipo).toBe("enlace");
    const url = new URL(String(enlace?.url));
    expect(url.origin).toBe("http://localhost:3000"); // APP_URL, nunca la cabecera Host
    expect(url.pathname).toBe("/reservar");
    expect(url.search).toBe(""); // el token viaja en el fragmento, no llega a registros del servidor
    const token = url.hash.replace("#t=", "");
    // En la base solo queda el hash del token.
    const [{ n }] = (await admin()<{ n: number }[]>`SELECT count(*)::int AS n FROM barberia.enlaces_reserva WHERE token_hash = ${token}`) as unknown as [{ n: number }];
    expect(n).toBe(0);

    const fecha = fechaLima(30);
    const [manana] = await jornada(ids.barbero.Brayan, fecha);
    const { sesionId } = await canjearToken(token);
    const sesion = (await leerSesionPorId(sesionId))!;
    expect(sesion.clienteNombre).toBe("Andrés");
    const { citaId } = await crearReserva(
      sesion,
      datosReserva(ids, { barberoId: ids.barbero.Brayan, servicioId: ids.servicio["Corte y barba"], horarioId: manana, inicio: instante(fecha, "10:00"), precio: "35.00", duracion: 60 }),
    );
    await enviarTodo();
    const solicitud = await ultimo(numero);
    expect(String(solicitud?.texto)).toContain("¡Listo, Andrés! Tu cita quedó agendada");
    expect(String(solicitud?.texto)).toContain("S/ 35.00");
    const botones = solicitud?.botones as { id: string; titulo: string }[];
    const confirmar = botones.find((b) => b.titulo === "Confirmado")!;

    // Otro remitente con el mismo botón: no cambia nada.
    const intruso = numeroDemo();
    await procesarNotificacion(lote(intruso, boton(confirmar.id, "Confirmado"), { nombre: "Intruso" }), { phoneNumberId: PHONE_ID });
    // Un evento con otro phone_number_id: se ignora.
    const ignorado = await procesarNotificacion(lote(numero, boton(confirmar.id, "Confirmado"), { phoneId: "otro-numero" }), { phoneNumberId: PHONE_ID });
    expect(ignorado.ignorados).toBe(1);
    // Un botón de otra versión de la cita: no confirma.
    await procesarNotificacion(lote(numero, boton(refConfirmar(citaId, 99), "Confirmado")), { phoneNumberId: PHONE_ID });
    const [antes] = await admin()<{ estado: string }[]>`SELECT estado FROM barberia.citas WHERE id = ${citaId}`;
    expect(antes!.estado).toBe("agendada");

    // El cliente confirma. Meta reenvía el MISMO evento: no se duplica el comprobante.
    const evento = boton(confirmar.id, "Confirmado");
    await procesarNotificacion(lote(numero, evento), { phoneNumberId: PHONE_ID });
    const repetido = await procesarNotificacion(lote(numero, evento), { phoneNumberId: PHONE_ID });
    expect(repetido.duplicados).toBe(1);
    // Un segundo toque (evento distinto) responde «ya estaba confirmada», sin otro comprobante.
    await procesarNotificacion(lote(numero, boton(confirmar.id, "Confirmado")), { phoneNumberId: PHONE_ID });
    await enviarTodo();

    const [cita] = await admin()<{ estado: string }[]>`SELECT estado FROM barberia.citas WHERE id = ${citaId}`;
    expect(cita!.estado).toBe("confirmada");
    const [{ comprobantes }] = (await admin()<{ comprobantes: number }[]>`
      SELECT count(*)::int AS comprobantes FROM barberia.mensajes_whatsapp WHERE cita_id = ${citaId} AND tipo = 'comprobante'`) as unknown as [{ comprobantes: number }];
    expect(comprobantes).toBe(1);
    const todos = (await salientes(numero)).map((m) => m.contenido);
    const imagenes = todos.filter((m) => m.tipo === "imagen");
    expect(imagenes).toHaveLength(1);
    expect(imagenes[0]!.citaId).toBe(citaId);
    expect(todos.some((m) => String(m.texto ?? "").includes("ya estaba confirmada"))).toBe(true);
    // El intruso no recibió datos de la cita.
    expect(JSON.stringify(await salientes(intruso))).not.toContain("Andrés");
  });

  it("después de reprogramar, el botón anterior queda invalidado", async () => {
    const numero = numeroDemo();
    const [cl] = await admin()<{ id: string }[]>`
      INSERT INTO barberia.clientes (nombre, whatsapp) VALUES ('Lucía', ${numero}) RETURNING id::text`;
    await admin()`INSERT INTO barberia.conversaciones (whatsapp) VALUES (${numero})`;
    const fecha = fechaLima(31);
    const [manana] = await jornada(ids.barbero.Mateo, fecha);
    const token = `${randomUUID()}${randomUUID()}`.replace(/-/g, "").slice(0, 43);
    const { createHash } = await import("node:crypto");
    await admin()`INSERT INTO barberia.enlaces_reserva (cliente_id, token_hash, vence_en) VALUES (${cl!.id}, ${createHash("sha256").update(token).digest("hex")}, now() + interval '20 minutes')`;
    const { sesionId } = await canjearToken(token);
    const sesion = (await leerSesionPorId(sesionId))!;
    const { citaId } = await crearReserva(
      sesion,
      datosReserva(ids, { barberoId: ids.barbero.Mateo, servicioId: ids.servicio["Corte clásico"], horarioId: manana, inicio: instante(fecha, "09:00"), precio: "15.00", duracion: 30 }),
    );
    const viejo = refConfirmar(citaId, 1);
    await reprogramarCita(citaId, { horarioId: manana, inicio: instante(fecha, "11:00"), precioEsperado: "15.00", versionEsperada: 1 }, { actor: "personal", actorId: "0" });
    await procesarNotificacion(lote(numero, boton(viejo, "Confirmado")), { phoneNumberId: PHONE_ID });
    const [c] = await admin()<{ estado: string; version: number }[]>`SELECT estado, version FROM barberia.citas WHERE id = ${citaId}`;
    expect(c).toEqual({ estado: "agendada", version: 2 });
    await procesarNotificacion(lote(numero, boton(refConfirmar(citaId, 2), "Confirmado")), { phoneNumberId: PHONE_ID });
    const [d] = await admin()<{ estado: string }[]>`SELECT estado FROM barberia.citas WHERE id = ${citaId}`;
    expect(d!.estado).toBe("confirmada");
  });

  it("los estados de entrega repetidos no retroceden ni duplican", async () => {
    const [m] = await admin()<{ id: string; ext: string }[]>`
      SELECT id::text, id_externo AS ext FROM barberia.mensajes_salida WHERE id_externo IS NOT NULL ORDER BY id DESC LIMIT 1`;
    const estado = (status: string) => ({
      object: "whatsapp_business_account",
      entry: [{ changes: [{ field: "messages", value: { metadata: { phone_number_id: PHONE_ID }, statuses: [{ id: m!.ext, status, timestamp: "1", recipient_id: "1" }] } }] }],
    });
    await procesarNotificacion(estado("delivered"), { phoneNumberId: PHONE_ID });
    const r = await procesarNotificacion(estado("delivered"), { phoneNumberId: PHONE_ID });
    expect(r.duplicados).toBe(1);
    await procesarNotificacion(estado("sent"), { phoneNumberId: PHONE_ID });
    const [f] = await admin()<{ estado: string }[]>`SELECT estado FROM barberia.mensajes_salida WHERE id = ${m!.id}`;
    expect(f!.estado).toBe("recibido");
  });

  it("la tarjeta PNG se genera solo con fuentes locales (sin descargas externas)", async () => {
    const [fila] = await admin()<{ id: string }[]>`SELECT id::text FROM barberia.citas WHERE estado = 'confirmada' ORDER BY id LIMIT 1`;
    const cita = (await obtenerCita(fila!.id))!;
    const espia = vi.spyOn(globalThis, "fetch");
    try {
      const png = await renderTarjeta(cita);
      expect(Buffer.from(png.subarray(1, 4)).toString()).toBe("PNG");
      // Textos largos con tildes, ñ y recorte con «…»: tampoco requieren fuentes externas.
      const largo = {
        ...cita,
        cliente: { ...cita.cliente, nombre: "María José Ñañez de la Peña y Ávila Zúñiga" },
        barbero: { ...cita.barbero, nombre: "Maximiliano Bartolomé" },
        sede: { ...cita.sede, direccion: "Jr. Ejemplo 1234, interior 5, frente al parque central, Santiago de Surco, Lima, Perú" },
      };
      await renderTarjeta(largo);
      expect(espia).not.toHaveBeenCalled();
    } finally {
      espia.mockRestore();
    }
  });
});
