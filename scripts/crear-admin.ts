// Vincula un usuario de Supabase Auth (UUID real de auth.users) con un perfil interno.
// Uso: npm run admin:crear -- <uuid> "Nombre" [admin|barbero] [barbero_id]
// Ejecutar solo desde un equipo autorizado con DATABASE_ADMIN_URL.
import { conexionAdmin, argumento } from "./_comun";

async function main() {
  const uuid = argumento(0);
  const nombre = argumento(1);
  const rol = argumento(2) ?? "admin";
  const barberoId = argumento(3);
  if (!uuid || !/^[0-9a-f-]{36}$/i.test(uuid) || !nombre) {
    console.error('Uso: npm run admin:crear -- <uuid-de-auth.users> "Nombre" [admin|barbero] [barbero_id]');
    process.exit(1);
  }
  if (rol !== "admin" && rol !== "barbero") throw new Error("El rol debe ser admin o barbero");
  if (rol === "barbero" && !barberoId) throw new Error("Un perfil de barbero necesita barbero_id");
  const sql = conexionAdmin();
  try {
    const [filaAuth] = await sql<{ hayAuth: boolean }[]>`SELECT to_regclass('auth.users') IS NOT NULL AS "hayAuth"`;
    const hayAuth = filaAuth?.hayAuth === true;
    if (hayAuth) {
      const usuario = await sql`SELECT 1 FROM auth.users WHERE id = ${uuid}::uuid`;
      if (usuario.length === 0) throw new Error("Ese UUID no existe en auth.users. Crea primero el usuario en Supabase Auth.");
    }
    await sql`
      INSERT INTO barberia.perfiles (auth_user_id, nombre, rol, barbero_id)
      VALUES (${uuid}::uuid, ${nombre}, ${rol}, ${barberoId ?? null})
      ON CONFLICT (auth_user_id) DO UPDATE
        SET nombre = EXCLUDED.nombre, rol = EXCLUDED.rol, barbero_id = EXCLUDED.barbero_id, activo = true`;
    console.log(`✔ Perfil ${rol} activo para ${nombre}`);
  } finally {
    await sql.end();
  }
}

main().catch((e) => {
  console.error("✖", e instanceof Error ? e.message : e);
  process.exit(1);
});
