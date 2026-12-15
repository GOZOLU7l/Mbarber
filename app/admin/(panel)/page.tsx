import Link from "next/link";
import { connection } from "next/server";
import { AlertTriangle, CalendarCheck2, CalendarClock, CheckCircle2, LifeBuoy, Wallet, XCircle } from "lucide-react";
import { Flash, Tarjeta, Titulo, flashDe } from "@/components/admin/ui";
import { requerirActorPagina } from "@/lib/server/personal";
import { contadoresMensajes, resumenPanel, type Periodo } from "@/lib/server/admin";
import { formatoSoles } from "@/lib/formato";

const PERIODOS: { v: Periodo; t: string }[] = [
  { v: "hoy", t: "Hoy" },
  { v: "semana", t: "7 días" },
  { v: "mes", t: "30 días" },
];

export default async function Panel({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await connection();
  const actor = await requerirActorPagina();
  const sp = await searchParams;
  const periodo: Periodo = sp.periodo === "semana" || sp.periodo === "mes" ? sp.periodo : "hoy";
  const r = await resumenPanel(actor, periodo);
  const m = actor.rol === "admin" ? await contadoresMensajes() : null;
  const tiles = [
    { t: "Citas de hoy", v: String(r.hoy), i: CalendarClock, href: "/admin/agenda" },
    { t: "Pendientes de confirmar", v: String(r.pendientes), i: AlertTriangle, href: "/admin/agenda?estado=agendada" },
    { t: "Confirmadas", v: String(r.confirmadas), i: CheckCircle2 },
    { t: "Atendidas", v: String(r.atendidas), i: CalendarCheck2 },
    { t: "Canceladas", v: String(r.canceladas), i: XCircle },
    { t: "Valor estimado atendido", v: formatoSoles(r.valor), i: Wallet, nota: "Estimado: esta versión no registra pagos." },
  ];
  return (
    <>
      <Flash {...flashDe(sp)} />
      <Titulo
        accion={
          <div className="flex gap-1 rounded-xl bg-white p-1 ring-1 ring-noche/10" role="group" aria-label="Periodo">
            {PERIODOS.map((p) => (
              <Link key={p.v} href={`/admin?periodo=${p.v}`} aria-current={p.v === periodo ? "page" : undefined} className={`inline-flex min-h-10 items-center rounded-lg px-3 text-sm font-semibold ${p.v === periodo ? "bg-noche text-marfil" : ""}`}>
                {p.t}
              </Link>
            ))}
          </div>
        }
      >
        Resumen
      </Titulo>
      <ul className="grid grid-cols-2 gap-3 md:grid-cols-3">
        {tiles.map(({ t, v, i: Icono, href, nota }) => {
          const cuerpo = (
            <Tarjeta className="h-full">
              <p className="flex items-center gap-2 text-sm font-semibold text-noche/60"><Icono size={16} aria-hidden /> {t}</p>
              <p className="titular mt-2 text-5xl">{v}</p>
              {nota && <p className="mt-1 text-xs text-noche/50">{nota}</p>}
            </Tarjeta>
          );
          return <li key={t}>{href ? <Link href={href} className="block h-full">{cuerpo}</Link> : cuerpo}</li>;
        })}
      </ul>
      <p className="mt-2 text-xs text-noche/50">Confirmadas, atendidas, canceladas y valor corresponden al periodo elegido (hora de Lima).</p>
      {m && (m.pendientes > 0 || m.fallidos > 0 || m.inciertos > 0 || m.ayuda > 0) && (
        <Tarjeta className="mt-6 flex flex-wrap items-center justify-between gap-3">
          <p className="flex items-center gap-2 text-sm">
            <LifeBuoy size={18} className="text-naranja" aria-hidden />
            {m.ayuda > 0 && <strong>{m.ayuda} pedido(s) de ayuda · </strong>}
            {m.pendientes} mensajes en cola · {m.fallidos} fallidos (7 días) · {m.inciertos} por conciliar
          </p>
          <Link href="/admin/mensajes" className="inline-flex min-h-11 items-center rounded-lg bg-noche px-4 text-sm font-bold text-marfil">Ver mensajes</Link>
        </Tarjeta>
      )}
    </>
  );
}
