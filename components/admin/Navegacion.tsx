"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { CalendarDays, Clock, LayoutDashboard, MapPin, MessageSquare, Scissors, Users, UserSquare2 } from "lucide-react";

const ENLACES = [
  { href: "/admin", texto: "Resumen", icono: LayoutDashboard, roles: ["admin", "barbero"] },
  { href: "/admin/agenda", texto: "Agenda", icono: CalendarDays, roles: ["admin", "barbero"] },
  { href: "/admin/clientes", texto: "Clientes", icono: Users, roles: ["admin", "barbero"] },
  { href: "/admin/barberos", texto: "Barberos", icono: UserSquare2, roles: ["admin"] },
  { href: "/admin/servicios", texto: "Servicios", icono: Scissors, roles: ["admin"] },
  { href: "/admin/horarios", texto: "Horarios", icono: Clock, roles: ["admin"] },
  { href: "/admin/sedes", texto: "Sedes", icono: MapPin, roles: ["admin"] },
  { href: "/admin/mensajes", texto: "Mensajes", icono: MessageSquare, roles: ["admin"] },
] as const;

export function Navegacion({ rol }: { rol: "admin" | "barbero" }) {
  const ruta = usePathname();
  return (
    <nav aria-label="Panel" className="flex gap-1 overflow-x-auto lg:flex-col">
      {ENLACES.filter((e) => (e.roles as readonly string[]).includes(rol)).map(({ href, texto, icono: Icono }) => {
        const activo = href === "/admin" ? ruta === "/admin" : ruta.startsWith(href);
        return (
          <Link
            key={href}
            href={href}
            aria-current={activo ? "page" : undefined}
            className={`flex min-h-11 shrink-0 items-center gap-2 rounded-lg px-3 text-sm font-semibold ${activo ? "bg-naranja text-noche" : "text-marfil/80 hover:bg-noche-3"}`}
          >
            <Icono size={18} aria-hidden /> {texto}
          </Link>
        );
      })}
    </nav>
  );
}
