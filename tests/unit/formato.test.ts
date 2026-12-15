import { describe, expect, it } from "vitest";
import {
  aCentimos,
  deCentimos,
  duracionTexto,
  enlaceWhatsApp,
  enmascararTelefono,
  fechaEnZona,
  formatoSoles,
  hora12,
  iniciales,
  normalizarTelefono,
  rangoHoras,
  rangoSoles,
  sumarDias,
} from "@/lib/formato";

describe("formato es-PE", () => {
  it("muestra soles con dos decimales", () => {
    expect(formatoSoles("35")).toBe("S/ 35.00");
    expect(formatoSoles("20.5")).toBe("S/ 20.50");
    expect(rangoSoles("15.00", "20.00")).toBe("S/ 15.00 – S/ 20.00");
    expect(rangoSoles("15.00", "15.00")).toBe("S/ 15.00");
  });

  it("convierte importes a céntimos sin errores de coma flotante", () => {
    expect(aCentimos("35.00")).toBe(3500);
    expect(aCentimos("0.10")).toBe(10);
    expect(aCentimos("19.99")).toBe(1999);
    expect(deCentimos(1999)).toBe("19.99");
  });

  it("usa formato de 12 horas en la zona de la sede", () => {
    const d = new Date("2027-03-04T14:30:00Z"); // 09:30 en Lima
    expect(hora12(d, "America/Lima")).toMatch(/^9:30\s?a\.\s?m\.$/);
    expect(rangoHoras(d, new Date("2027-03-04T19:00:00Z"), "America/Lima")).toMatch(/9:30\s?a\.\s?m\..*2:00\s?p\.\s?m\./);
    expect(fechaEnZona(new Date("2027-03-05T03:00:00Z"), "America/Lima")).toBe("2027-03-04");
  });

  it("describe duraciones", () => {
    expect(duracionTexto(30)).toBe("30 min");
    expect(duracionTexto(60)).toMatch(/1 h/);
  });

  it("suma días civiles", () => {
    expect(sumarDias("2027-12-31", 1)).toBe("2028-01-01");
  });

  it("normaliza teléfonos peruanos y enmascara", () => {
    expect(normalizarTelefono("987654321")).toBe("+51987654321");
    expect(normalizarTelefono("51987654321")).toBe("+51987654321");
    expect(normalizarTelefono("+51 987 654 321")).toBe("+51987654321");
    expect(normalizarTelefono("hola")).toBeNull();
    expect(enmascararTelefono("+51987654321")).not.toContain("987654");
  });

  it("arma el enlace de WhatsApp sin datos personales", () => {
    expect(enlaceWhatsApp("+51987654321", "Hola")).toBe("https://wa.me/51987654321?text=Hola");
  });

  it("calcula iniciales", () => {
    expect(iniciales("Brayan Dávila")).toBe("BD");
    expect(iniciales("Mateo")).toBe("MA");
  });
});
