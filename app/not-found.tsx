import Link from "next/link";
import { Logo } from "@/components/marca/Logo";

export default function NoEncontrado() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col items-start justify-center gap-4 px-6">
      <Logo />
      <h1 className="titular text-6xl">Página no encontrada</h1>
      <Link href="/" className="inline-flex min-h-11 items-center rounded-lg bg-noche px-4 font-bold text-marfil">Ir al inicio</Link>
    </main>
  );
}
