import { createHmac, randomUUID } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import { admin } from "../soporte/ayudas";

// Credenciales FICTICIAS: el envío nunca se ejecuta (after() está simulado) y no hay red.
process.env.WHATSAPP_MODE = "cloud";
process.env.WHATSAPP_PHONE_NUMBER_ID = "100000000000001";
process.env.WHATSAPP_ACCESS_TOKEN = "token-ficticio-de-pruebas";
process.env.WHATSAPP_APP_SECRET = "secreto-ficticio-de-pruebas";
process.env.WHATSAPP_VERIFY_TOKEN = "verificacion-ficticia";
process.env.WHATSAPP_GRAPH_VERSION = "v99.0";

vi.mock("next/server", async (original) => ({ ...(await original<typeof import("next/server")>()), after: vi.fn() }));

const { GET, POST } = await import("@/app/api/whatsapp/webhook/route");

function cuerpo(numero: string, idMensaje: string, phoneId = "100000000000001") {
  return JSON.stringify({
    object: "whatsapp_business_account",
    entry: [{ changes: [{ field: "messages", value: { metadata: { phone_number_id: phoneId }, contacts: [{ wa_id: numero.slice(1), profile: { name: "Prueba" } }], messages: [{ from: numero.slice(1), id: idMensaje, type: "text", text: { body: "Hola" } }] } }] }],
  });
}
function firmar(crudo: string, secreto = "secreto-ficticio-de-pruebas") {
  return `sha256=${createHmac("sha256", secreto).update(crudo).digest("hex")}`;
}
function solicitud(crudo: string, firma: string) {
  return new Request("http://localhost:3000/api/whatsapp/webhook", { method: "POST", body: crudo, headers: { "x-hub-signature-256": firma, "content-type": "application/json" } });
}
async function eventos(id: string) {
  return (await admin()`SELECT 1 FROM barberia.eventos_whatsapp WHERE id_evento = ${id}`).length;
}

describe("webhook de WhatsApp Cloud", () => {
  it("verifica el desafío solo con el token correcto", async () => {
    const ok = await GET(new Request("http://localhost/api/whatsapp/webhook?hub.mode=subscribe&hub.verify_token=verificacion-ficticia&hub.challenge=123"));
    expect(ok.status).toBe(200);
    expect(await ok.text()).toBe("123");
    const ko = await GET(new Request("http://localhost/api/whatsapp/webhook?hub.mode=subscribe&hub.verify_token=otro&hub.challenge=123"));
    expect(ko.status).toBe(403);
  });

  it("una firma inválida no cambia nada", async () => {
    const id = `wamid.${randomUUID()}`;
    const crudo = cuerpo("+51900007777", id);
    expect((await POST(solicitud(crudo, firmar(crudo, "otro-secreto")))).status).toBe(401);
    expect((await POST(solicitud(crudo, "")))).toHaveProperty("status", 401);
    // Firma calculada sobre otro cuerpo (alteración después de firmar).
    expect((await POST(solicitud(crudo.replace("Hola", "Hola!"), firmar(crudo)))).status).toBe(401);
    expect(await eventos(id)).toBe(0);
  });

  it("acepta la firma válida, persiste antes de responder y deduplica reintentos", async () => {
    const id = `wamid.${randomUUID()}`;
    const crudo = cuerpo("+51900007778", id);
    expect((await POST(solicitud(crudo, firmar(crudo)))).status).toBe(200);
    expect(await eventos(id)).toBe(1);
    const antes = await admin()`SELECT 1 FROM barberia.mensajes_salida WHERE destino = '+51900007778'`;
    expect((await POST(solicitud(crudo, firmar(crudo)))).status).toBe(200);
    const despues = await admin()`SELECT 1 FROM barberia.mensajes_salida WHERE destino = '+51900007778'`;
    expect(despues.length).toBe(antes.length);
  });

  it("ignora eventos de otro phone_number_id", async () => {
    const id = `wamid.${randomUUID()}`;
    const crudo = cuerpo("+51900007779", id, "999");
    expect((await POST(solicitud(crudo, firmar(crudo)))).status).toBe(200);
    expect(await eventos(id)).toBe(0);
  });
});
