import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { simuladorHabilitado } from "@/lib/env";
import { ChatSimulador } from "@/components/reserva/ChatSimulador";

export const metadata: Metadata = { title: "Simulador de WhatsApp", robots: { index: false, follow: false } };

export default async function PaginaSimulador() {
  await connection();
  if (!simuladorHabilitado()) notFound();
  return <ChatSimulador />;
}
