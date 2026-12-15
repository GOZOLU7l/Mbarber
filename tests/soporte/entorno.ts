import { afterAll } from "vitest";
import { URL_APP } from "./config";

// Variables de la aplicación durante las pruebas (sin Meta ni Supabase).
process.env.DATABASE_URL = URL_APP;
process.env.APP_URL = "http://localhost:3000";
process.env.SESSION_SECRET = "secreto-de-pruebas-0123456789-abcdefghijklmnopqrstuvwxyz";
process.env.WHATSAPP_MODE ??= "simulator";
process.env.WHATSAPP_BUSINESS_NUMBER = "+51900000099";
process.env.RESERVATION_LINK_TTL_MINUTES = "20";
process.env.VERCEL_ENV = "";
delete process.env.NEXT_PUBLIC_SUPABASE_URL;
delete process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

afterAll(async () => {
  const g = globalThis as unknown as { __davilaSql?: { end: (o: { timeout: number }) => Promise<void> } };
  await g.__davilaSql?.end({ timeout: 5 });
  g.__davilaSql = undefined;
});
