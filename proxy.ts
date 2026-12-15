import { NextResponse, type NextRequest } from "next/server";
import { actualizarSesion } from "@/lib/supabase/proxy";

const PUBLICAS_ADMIN = ["/admin/login", "/admin/recuperar", "/admin/restablecer"];

export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;

  // El simulador nunca se sirve en producción.
  if (pathname.startsWith("/demo") || pathname.startsWith("/api/demo")) {
    if (process.env.VERCEL_ENV === "production" || process.env.WHATSAPP_MODE !== "simulator") {
      return new NextResponse("No encontrado", { status: 404 });
    }
    return NextResponse.next();
  }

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
  matcher: ["/admin/:path*", "/auth/:path*", "/demo/:path*", "/api/demo/:path*"],
};
