import type { Metadata } from "next";
import { ReservaApp } from "@/components/reserva/ReservaApp";

export const metadata: Metadata = { title: "Reserva tu cita", robots: { index: false, follow: false } };

// El enlace de WhatsApp abre directamente esta página (sin portada intermedia).
export default function PaginaReservar() {
  return <ReservaApp />;
}
