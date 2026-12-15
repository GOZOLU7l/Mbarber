import type { Metadata } from "next";
import { Logo } from "@/components/marca/Logo";
import { Campo, Flash, claseBotonNaranja, claseInput, flashDe } from "@/components/admin/ui";
import { restablecerClave } from "@/app/admin/acciones";

export const metadata: Metadata = { title: "Nueva contraseña", robots: { index: false, follow: false } };

export default async function Restablecer({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const flash = flashDe(await searchParams);
  return (
    <main className="flex min-h-dvh items-center justify-center bg-noche p-4">
      <div className="w-full max-w-sm rounded-3xl bg-marfil p-6">
        <Logo />
        <h1 className="titular mt-4 text-4xl">Nueva contraseña</h1>
        <Flash {...flash} />
        <form action={restablecerClave} className="mt-3 flex flex-col gap-3">
          <Campo etiqueta="Nueva contraseña (mínimo 10 caracteres)">
            <input name="password" type="password" minLength={10} required autoComplete="new-password" className={claseInput} />
          </Campo>
          <Campo etiqueta="Repite la contraseña">
            <input name="confirmar" type="password" minLength={10} required autoComplete="new-password" className={claseInput} />
          </Campo>
          <button type="submit" className={claseBotonNaranja}>Guardar</button>
        </form>
      </div>
    </main>
  );
}
