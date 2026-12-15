import { MARCA } from "@/lib/config/marca";

/** Logotipo tipográfico original: monograma en rombo + nombre. */
export function Logo({ claro = false, compacto = false }: { claro?: boolean; compacto?: boolean }) {
  return (
    <span className="inline-flex items-center gap-2" aria-label={MARCA.nombre}>
      <svg width="30" height="30" viewBox="0 0 32 32" aria-hidden="true">
        <rect x="4" y="4" width="24" height="24" rx="5" transform="rotate(45 16 16)" fill="#FF6A21" />
        <path d="M11 10h5.5c4 0 6.5 2.4 6.5 6s-2.5 6-6.5 6H11z M14.4 13v6h2c2 0 3.2-1.1 3.2-3s-1.2-3-3.2-3z" fill="#0B1120" />
      </svg>
      {!compacto && (
        <span className={`titular text-2xl ${claro ? "text-marfil" : "text-noche"}`}>
          Davila<span className="text-naranja">Barber</span>
        </span>
      )}
    </span>
  );
}
