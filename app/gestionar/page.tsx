import type { Metadata } from "next";
import { GestionApp } from "@/components/reserva/GestionApp";

export const metadata: Metadata = { title: "Gestiona tu cita", robots: { index: false, follow: false } };

export default function PaginaGestionar() {
  return <GestionApp />;
}
