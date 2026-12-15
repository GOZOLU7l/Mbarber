import type { Metadata } from "next";
import { Clock4, MessageCircle } from "lucide-react";
import { Logo } from "@/components/marca/Logo";
import { MARCA } from "@/lib/config/marca";

export const metadata: Metadata = {
  title: `${MARCA.nombre} · En configuración`,
  robots: { index: false, follow: false },
};

// Página estática: no lee variables privadas ni la base de datos.
// El proxy la muestra mientras falte configuración en el servidor.
export default function EnConfiguracion() {
  return (
    <main className="relative flex min-h-dvh flex-col overflow-hidden bg-noche text-marfil">
      <div className="rayas absolute inset-0 opacity-60" aria-hidden />
      <div className="relative mx-auto flex w-full max-w-xl flex-1 flex-col justify-center gap-6 px-6 py-16">
        <Logo claro />
        <p className="inline-flex items-center gap-2 self-start rounded-full bg-naranja/15 px-3 py-1 text-sm font-semibold text-naranja">
          <Clock4 size={16} aria-hidden /> En configuración
        </p>
        <h1 className="titular text-5xl sm:text-6xl">
          Estamos preparando <span className="text-naranja">la agenda</span>
        </h1>
        <p className="text-lg text-marfil/80">
          Muy pronto podrás reservar tu cita en línea. Mientras tanto, escríbenos por WhatsApp o visítanos en el local.
        </p>
        <p className="flex items-start gap-2 text-sm text-marfil/60">
          <MessageCircle size={18} className="mt-0.5 shrink-0" aria-hidden />
          Vuelve a intentarlo en unos minutos.
        </p>
        <details className="mt-6 rounded-xl bg-white/5 p-4 text-sm text-marfil/70 ring-1 ring-white/10">
          <summary className="cursor-pointer font-semibold text-marfil/80">¿Administras este sitio?</summary>
          <p className="mt-2">
            Faltan variables de entorno en el servidor. En Vercel abre <strong>Logs</strong> y busca el mensaje
            «[configuracion]»: indica qué variables faltan (sin mostrar valores). Cárgalas en Settings → Environment
            Variables, vuelve a desplegar y sigue la guía DESPLIEGUE.md.
          </p>
        </details>
      </div>
    </main>
  );
}
