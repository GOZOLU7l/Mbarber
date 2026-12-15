import "server-only";
import { cookies } from "next/headers";
import { createServerClient } from "@supabase/ssr";
import { configSupabase } from "@/lib/supabase/config";

/** Cliente de Supabase con la sesión del personal (cookies). null si falta configuración. */
export async function clienteSupabaseServidor() {
  const cfg = configSupabase();
  if (!cfg) return null;
  const jar = await cookies();
  return createServerClient(cfg.url, cfg.clave, {
    cookies: {
      getAll: () => jar.getAll(),
      setAll: (lista) => {
        try {
          for (const { name, value, options } of lista) jar.set(name, value, options);
        } catch {
          // En componentes de servidor no se pueden escribir cookies; el proxy las renueva.
        }
      },
    },
  });
}
