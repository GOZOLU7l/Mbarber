"use client";
import { Clock, LinkIcon, MessageCircle } from "lucide-react";
import { Logo } from "@/components/marca/Logo";

export function PantallaEnlace({ motivo, volverUrl }: { motivo: "vencida" | "usada" | "sin_sesion" | "invalido"; volverUrl: string | null }) {
  const textos = {
    vencida: { t: "Tu enlace venció", d: "Por seguridad, cada enlace dura pocos minutos." },
    usada: { t: "Este enlace ya se usó", d: "Cada enlace sirve para una sola reserva." },
    invalido: { t: "Enlace no válido", d: "El enlace está incompleto o no existe." },
    sin_sesion: { t: "Abre tu enlace de WhatsApp", d: "Para reservar necesitas el enlace personal que te enviamos por WhatsApp." },
  }[motivo];
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center gap-6 px-6 py-10">
      <Logo />
      <div className="rounded-3xl bg-noche p-6 text-marfil">
        {motivo === "vencida" ? <Clock className="text-naranja" size={36} aria-hidden /> : <LinkIcon className="text-naranja" size={36} aria-hidden />}
        <h1 className="titular mt-3 text-5xl">{textos.t}</h1>
        <p className="mt-3 text-marfil/80">{textos.d}</p>
        <ol className="mt-4 list-decimal space-y-1 pl-5 text-sm text-marfil/80">
          <li>Vuelve al chat de WhatsApp.</li>
          <li>Escribe <strong>«Agendar cita»</strong>.</li>
          <li>Toca el nuevo enlace que te enviaremos.</li>
        </ol>
      </div>
      {volverUrl && (
        <a href={volverUrl} className="flex min-h-14 items-center justify-center gap-2 rounded-2xl bg-naranja text-lg font-bold text-noche">
          <MessageCircle aria-hidden /> Pedir un enlace nuevo
        </a>
      )}
    </main>
  );
}
