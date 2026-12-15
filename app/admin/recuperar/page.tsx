import type { Metadata } from "next";
import Link from "next/link";
import { Logo } from "@/components/marca/Logo";
import { Campo, Flash, claseBotonNaranja, claseInput, flashDe } from "@/components/admin/ui";
import { pedirRecuperacion } from "@/app/admin/acciones";

export const metadata: Metadata = { title: "Recuperar contraseña", robots: { index: false, follow: false } };

export default async function Recuperar({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const flash = flashDe(await searchParams);
  return (
    <main className="flex min-h-dvh items-center justify-center bg-noche p-4">
      <div className="w-full max-w-sm rounded-3xl bg-marfil p-6">
        <Logo />
        <h1 className="titular mt-4 text-4xl">Recuperar contraseña</h1>
        <Flash {...flash} />
        <form action={pedirRecuperacion} className="mt-3 flex flex-col gap-3">
          <Campo etiqueta="Correo del personal">
            <input name="email" type="email" required className={claseInput} />
          </Campo>
          <button type="submit" className={claseBotonNaranja}>Enviar enlace</button>
          <Link href="/admin/login" className="inline-flex min-h-11 items-center justify-center text-sm font-semibold text-noche/70">Volver</Link>
        </form>
      </div>
    </main>
  );
}
