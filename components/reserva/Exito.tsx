"use client";
import { CheckCircle2, Clock4, MessageCircle, PartyPopper } from "lucide-react";
import { Resumen } from "@/components/reserva/Resumen";
import { Aviso } from "@/components/reserva/ui";
import { primerNombre } from "@/lib/formato";
import type { CitaResumen, EstadoMensajeria } from "@/lib/tipos";

export function Exito({
  cita,
  mensajeria,
  volverUrl,
  onReenviar,
  reenviando,
  titulo,
}: {
  cita: CitaResumen;
  mensajeria: EstadoMensajeria | null;
  volverUrl: string | null;
  onReenviar: () => void;
  reenviando: boolean;
  titulo?: string;
}) {
  const nombre = primerNombre(cita.cliente.nombre);
  const confirmada = cita.estado === "confirmada";
  return (
    <div className="mx-auto flex max-w-xl flex-col gap-5 px-4 py-8">
      <div className="rounded-3xl bg-noche p-6 text-marfil">
        <PartyPopper className="text-naranja" size={36} aria-hidden />
        <h1 className="titular mt-3 text-5xl" data-testid="exito-titulo">
          {titulo ?? `¡Listo, ${nombre}! Tu cita quedó agendada`}
        </h1>
        {confirmada ? (
          <p className="mt-3 inline-flex items-center gap-2 rounded-full bg-emerald-500/15 px-3 py-1 text-sm font-semibold text-emerald-300">
            <CheckCircle2 size={16} aria-hidden /> Asistencia confirmada
          </p>
        ) : cita.estado === "agendada" ? (
          <p className="mt-3 inline-flex items-center gap-2 rounded-full bg-naranja/15 px-3 py-1 text-sm font-semibold text-naranja-suave">
            <Clock4 size={16} aria-hidden /> Falta confirmar tu asistencia
          </p>
        ) : (
          <p className="mt-3 text-sm text-marfil/80">Estado: {cita.estado}</p>
        )}
      </div>

      {cita.estado === "agendada" && (
        <>
          {(mensajeria === "enviado" || mensajeria === "simulado") && (
            <Aviso tono="ok">Te enviamos el resumen por WhatsApp. Toca <strong>«Confirmado»</strong> en el chat para confirmar tu asistencia.</Aviso>
          )}
          {mensajeria === "pendiente" && (
            <Aviso tono="info">Tu cita está guardada. Estamos enviando el mensaje de WhatsApp; puede tardar unos minutos.</Aviso>
          )}
          {mensajeria === "fallido" && (
            <Aviso
              tono="info"
              accion={
                <button type="button" onClick={onReenviar} disabled={reenviando} className="min-h-11 self-start rounded-lg bg-noche px-4 font-semibold text-marfil disabled:opacity-50">
                  {reenviando ? "Reintentando…" : "Reintentar envío"}
                </button>
              }
            >
              Tu cita <strong>sí quedó guardada</strong>, pero no pudimos enviarte el mensaje de WhatsApp.
            </Aviso>
          )}
          {mensajeria === "desactivado" && (
            <Aviso tono="info">Tu cita quedó guardada. Los mensajes de WhatsApp no están activos ahora; el equipo te contactará para confirmar.</Aviso>
          )}
        </>
      )}

      <Resumen
        datos={{
          inicio: cita.inicio,
          fin: cita.fin,
          zona: cita.sede.zona,
          cliente: cita.cliente.nombre,
          barbero: cita.barbero.nombre,
          servicio: cita.servicio.nombre,
          duracion: cita.duracion,
          precio: cita.precio,
          sede: cita.sede.nombre,
          direccion: cita.sede.direccion,
        }}
      />

      {volverUrl && (
        <a href={volverUrl} className="flex min-h-14 items-center justify-center gap-2 rounded-2xl bg-naranja text-lg font-bold text-noche shadow-lg shadow-naranja/25">
          <MessageCircle aria-hidden /> Volver a WhatsApp
        </a>
      )}
    </div>
  );
}
