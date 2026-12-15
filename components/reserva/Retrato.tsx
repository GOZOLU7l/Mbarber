import { iniciales } from "@/lib/formato";

/** Foto recortada sin deformar (object-cover) o composición con iniciales si falta. */
export function Retrato({
  nombre,
  fotoUrl,
  className = "",
  tamanoIniciales = "text-7xl",
}: {
  nombre: string;
  fotoUrl: string | null;
  className?: string;
  tamanoIniciales?: string;
}) {
  if (fotoUrl) {
    return <img src={fotoUrl} alt={`Retrato de ${nombre}`} className={`h-full w-full object-cover object-top ${className}`} loading="lazy" />;
  }
  return (
    <div
      role="img"
      aria-label={`Iniciales de ${nombre}`}
      className={`rayas flex h-full w-full items-center justify-center bg-noche-2 ${className}`}
    >
      <span className={`titular text-naranja ${tamanoIniciales}`}>{iniciales(nombre)}</span>
    </div>
  );
}
