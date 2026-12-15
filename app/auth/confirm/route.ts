import { NextResponse, type NextRequest } from "next/server";
import type { EmailOtpType } from "@supabase/supabase-js";
import { clienteSupabaseServidor } from "@/lib/supabase/server";
import { appUrl } from "@/lib/env";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Enlaces de correo de Supabase (recuperación de contraseña). Redirige solo a rutas internas. */
export async function GET(request: NextRequest) {
  const p = request.nextUrl.searchParams;
  const destino = p.get("next") ?? "/admin";
  const seguro = destino.startsWith("/admin") && !destino.startsWith("//") ? destino : "/admin";
  const base = appUrl().origin;
  const supabase = await clienteSupabaseServidor();
  if (!supabase) return NextResponse.redirect(`${base}/admin/login?motivo=config`);
  const tokenHash = p.get("token_hash");
  const tipo = p.get("type") as EmailOtpType | null;
  const code = p.get("code");
  let ok = false;
  if (tokenHash && tipo) ok = !(await supabase.auth.verifyOtp({ type: tipo, token_hash: tokenHash })).error;
  else if (code) ok = !(await supabase.auth.exchangeCodeForSession(code)).error;
  return NextResponse.redirect(ok ? `${base}${seguro}` : `${base}/admin/login?motivo=enlace`);
}
