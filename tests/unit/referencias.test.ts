import { describe, expect, it } from "vitest";
import { leerReferencia, refConfirmar, refGestion } from "@/lib/whatsapp/contenido";
import { nombreValido } from "@/lib/whatsapp/entrada";
import { esTokenValido, tokenAleatorio } from "@/lib/server/cripto";

describe("referencias de botones", () => {
  it("acepta la referencia firmada y conserva la versión", () => {
    expect(leerReferencia(refConfirmar("42", 3))).toEqual({ tipo: "confirmar", citaId: "42", version: 3 });
    expect(leerReferencia(refGestion("42"))).toEqual({ tipo: "gestion", citaId: "42" });
  });

  it("rechaza referencias alteradas", () => {
    const r = refConfirmar("42", 3);
    expect(leerReferencia(r.replace(":42:", ":43:"))).toEqual({ tipo: "invalida" });
    expect(leerReferencia(r.replace(":3:", ":4:"))).toEqual({ tipo: "invalida" });
    expect(leerReferencia("conf:42:3:0000000000000000")).toEqual({ tipo: "invalida" });
    expect(leerReferencia("cualquier cosa")).toEqual({ tipo: "invalida" });
  });
});

describe("tokens de enlace", () => {
  it("genera 32 bytes aleatorios en base64url", () => {
    const t = tokenAleatorio();
    expect(t).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(esTokenValido(t)).toBe(true);
    expect(esTokenValido("corto")).toBe(false);
    expect(tokenAleatorio()).not.toBe(t);
  });
});

describe("nombre del cliente", () => {
  it("acepta nombres y rechaza contenido no válido", () => {
    expect(nombreValido("  andrés   pérez ")).toBe("Andrés Pérez");
    expect(nombreValido("A")).toBeNull();
    expect(nombreValido("http://spam.example")).toBeNull();
    expect(nombreValido("12345")).toBeNull();
  });
});
