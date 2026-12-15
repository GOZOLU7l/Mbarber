import type { Metadata } from "next";
import { LogOut } from "lucide-react";
import { Logo } from "@/components/marca/Logo";
import { Navegacion } from "@/components/admin/Navegacion";
import { AutoRefresco } from "@/components/admin/AutoRefresco";
import { requerirActorPagina } from "@/lib/server/personal";
import { estadoWhatsApp } from "@/lib/env";
import { cerrarSesion } from "@/app/admin/acciones";

export const metadata: Metadata = { title: "Panel", robots: { index: false, follow: false } };

export default async function LayoutPanel({ children }: { children: React.ReactNode }) {
  const actor = await requerirActorPagina();
  const wa = estadoWhatsApp();
  return (
    <div className="min-h-dvh lg:grid lg:grid-cols-[240px_1fr]">
      <aside className="bg-noche p-3 text-marfil lg:min-h-dvh lg:p-4">
        <div className="mb-3 flex items-center justify-between gap-2 lg:mb-6 lg:block">
          <Logo claro />
          <p className="text-xs text-marfil/60 lg:mt-2">
            {actor.nombre} · {actor.rol === "admin" ? "Administrador" : "Barbero"}
          </p>
        </div>
        <Navegacion rol={actor.rol} />
        <form action={cerrarSesion} className="mt-3 lg:mt-8">
          <button type="submit" className="flex min-h-11 items-center gap-2 rounded-lg px-3 text-sm text-marfil/70 hover:text-marfil">
            <LogOut size={18} aria-hidden /> Cerrar sesión
          </button>
        </form>
      </aside>
      <div className="min-w-0">
        {wa.modo !== "cloud" && (
          <div className={`px-4 py-2 text-center text-sm font-semibold ${wa.modo === "simulator" ? "bg-amber-200 text-noche" : "bg-red-100 text-red-900"}`}>
            {wa.modo === "simulator" ? "WhatsApp en modo SIMULADOR: los mensajes solo aparecen en /demo/chat." : wa.aviso}
          </div>
        )}
        <main className="mx-auto max-w-6xl p-4 lg:p-8">{children}</main>
      </div>
      <AutoRefresco />
    </div>
  );
}
