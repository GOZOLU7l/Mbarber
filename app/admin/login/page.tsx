import type { Metadata } from "next";
import Link from "next/link";
import { Logo } from "@/components/marca/Logo";
import { Campo, Flash, claseBotonNaranja, claseInput, flashDe } from "@/components/admin/ui";
import { configSupabase } from "@/lib/supabase/config";
import { iniciarSesion } from "@/app/admin/acciones";

export const metadata: Metadata = { title: "Acceso del personal", robots: { index: false, follow: false } };

const MOTIVOS: Record<string, string> = {
  perfil: "Inicia sesión con una cuenta del personal activa.",
  enlace: "El enlace del correo venció o ya se usó.",
  config: "Falta configurar Supabase.",
};

export default async function Login({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const flash = flashDe(sp);
  const motivo = typeof sp.motivo === "string" ? MOTIVOS[sp.motivo] : undefined;
  const configurado = !!configSupabase();
  return (
    <main className="flex min-h-dvh items-center justify-center bg-noche p-4">
      <div className="w-full max-w-sm rounded-3xl bg-marfil p-6 shadow-2xl">
        <Logo />
        <h1 className="titular mt-4 text-4xl">Acceso del personal</h1>
        <p className="mb-4 text-sm text-noche/60">Agenda y gestión de DavilaBarber.</p>
        <Flash ok={flash.ok} error={flash.error ?? motivo} />
        {!configurado ? (
          <p className="rounded-xl bg-red-50 p-3 text-sm text-red-900 wrap-anywhere">Configura NEXT_PUBLIC_SUPABASE_URL y NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY.</p>
        ) : (
          <form action={iniciarSesion} className="flex flex-col gap-3">
            <Campo etiqueta="Correo">
              <input name="email" type="email" required autoComplete="username" className={claseInput} />
            </Campo>
            <Campo etiqueta="Contraseña">
              <input name="password" type="password" required autoComplete="current-password" className={claseInput} />
            </Campo>
            <button type="submit" className={`${claseBotonNaranja} mt-2 min-h-12 text-base`}>Entrar</button>
            <Link href="/admin/recuperar" className="inline-flex min-h-11 items-center justify-center text-sm font-semibold text-noche/70 hover:text-noche">
              Olvidé mi contraseña
            </Link>
          </form>
        )}
      </div>
    </main>
  );
}
