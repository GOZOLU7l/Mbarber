// ─────────────────────────────────────────────────────────────
// MARCA: cambia aquí el nombre, lemas, colores y textos visibles.
// Los colores también están en app/globals.css (variables --color-*).
// ─────────────────────────────────────────────────────────────
export const MARCA = {
  nombre: "DavilaBarber",
  nombreCorto: "Davila",
  // Titular de la portada: la parte «destacado» va en naranja.
  titular: { normal: "Cortes con", destacado: "actitud" },
  etiqueta: "Barbería en Lima",
  lema: "Reserva en un minuto por WhatsApp: eliges barbero, servicio y hora desde tu celular.",
  descripcion:
    "Barbería en Lima. Elige barbero, servicio y hora desde tu celular y confirma tu asistencia por WhatsApp.",
  locale: "es-PE",
  moneda: "PEN",
  zonaPorDefecto: "America/Lima",
  colores: {
    noche: "#0B1120",
    naranja: "#FF6A21",
    marfil: "#F7F4EE",
  },
  mensajeInicial: "Hola, quiero agendar una cita",
  pagoEnLocal: "El pago se realiza en el local.",
} as const;
