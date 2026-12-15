import { NextResponse, type NextRequest } from "next/server";
import { createServerClient } from "@supabase/ssr";
import { configSupabase } from "@/lib/supabase/config";

/** Renueva la sesión de Supabase en cada solicitud del panel y devuelve el usuario validado. */
export async function actualizarSesion(request: NextRequest): Promise<{ respuesta: NextResponse; usuarioId: string | null }> {
  let respuesta = NextResponse.next({ request });
  const cfg = configSupabase();
  if (!cfg) return { respuesta, usuarioId: null };
  const supabase = createServerClient(cfg.url, cfg.clave, {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll: (lista) => {
        for (const { name, value } of lista) request.cookies.set(name, value);
        respuesta = NextResponse.next({ request });
        for (const { name, value, options } of lista) respuesta.cookies.set(name, value, options);
      },
    },
  });
  // getClaims valida la firma del JWT (o consulta a Auth). No confiar en getSession en el servidor.
  const { data } = await supabase.auth.getClaims();
  const sub = data?.claims?.sub;
  return { respuesta, usuarioId: typeof sub === "string" ? sub : null };
}
