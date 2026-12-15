import { NextResponse, type NextRequest } from "next/server";
import { variablesFaltantes } from "@/lib/env";
import { actualizarSesion } from "@/lib/supabase/proxy";

const PUBLICAS_ADMIN = ["/admin/login", "/admin/recuperar", "/admin/restablecer"];
const PAGINA_CONFIGURACION = "/configuracion";

let avisado = "";
/** Registra una sola vez por instancia QUÉ variables faltan (solo nombres, nunca valores). */
function avisar(faltan: string[]) {
  const clave = faltan.join(",");
  if (clave === avisado) return;
  avisado = clave;
  console.error(`[configuracion] Faltan o son inválidas: ${clave}. Cárgalas en Vercel → Settings → Environment Variables y vuelve a desplegar.`);
}

export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;

  // Sin configuración completa, el sitio muestra «en configuración» en lugar de un error.
  const faltan = variablesFaltantes();
  if (faltan.length > 0) {
    avisar(faltan);
    if (pathname === PAGINA_CONFIGURACION) return NextResponse.next();
    if (pathname.startsWith("/api/")) {
      return NextResponse.json(
        { error: { codigo: "configuracion_pendiente", mensaje: "El servicio se está configurando. Intenta más tarde." } },
        { status: 503, headers: { "Retry-After": "300", "Cache-Control": "no-store" } },
      );
    }
    const url = request.nextUrl.clone();
    url.pathname = PAGINA_CONFIGURACION;
    url.search = "";
    return NextResponse.rewrite(url, { status: 503, headers: { "Retry-After": "300", "Cache-Control": "no-store" } });
  }
  if (pathname === PAGINA_CONFIGURACION) {
    const url = request.nextUrl.clone();
    url.pathname = "/";
    return NextResponse.redirect(url);
  }

  // El simulador nunca se sirve en producción.
  if (pathname.startsWith("/demo") || pathname.startsWith("/api/demo")) {
    if (process.env.VERCEL_ENV === "production" || process.env.WHATSAPP_MODE !== "simulator") {
      return new NextResponse("No encontrado", { status: 404 });
    }
    return NextResponse.next();
  }

  if (!pathname.startsWith("/admin") && !pathname.startsWith("/auth")) return NextResponse.next();

  const { respuesta, usuarioId } = await actualizarSesion(request);
  if (pathname.startsWith("/admin") && !PUBLICAS_ADMIN.some((p) => pathname.startsWith(p)) && !usuarioId) {
    const url = request.nextUrl.clone();
    url.pathname = "/admin/login";
    url.search = "";
    return NextResponse.redirect(url);
  }
  return respuesta;
}

export const config = {
  // Todas las rutas salvo archivos estáticos de Next y robots.txt.
  matcher: ["/((?!_next/static|_next/image|favicon.ico|robots.txt).*)"],
};
