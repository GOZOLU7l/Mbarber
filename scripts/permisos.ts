// Aplica supabase/permisos/permisos_app.sql. Opcionalmente fija la contraseña del rol
// davila_app leyendo APP_DB_PASSWORD del entorno de la terminal (nunca de un archivo versionado).
// Uso: npm run db:permisos
import { readFileSync } from "node:fs";
import path from "node:path";
import { conexionAdmin } from "./_comun";

async function main() {
  const sql = conexionAdmin();
  try {
    const contenido = readFileSync(path.join(process.cwd(), "supabase", "permisos", "permisos_app.sql"), "utf8");
    await sql.unsafe(contenido);
    console.log("✔ Permisos de davila_app aplicados");
    const clave = process.env.APP_DB_PASSWORD;
    if (clave) {
      if (clave.length < 16) throw new Error("APP_DB_PASSWORD debe tener al menos 16 caracteres");
      // ALTER ROLE no acepta parámetros: se escapa como literal.
      await sql.unsafe(`ALTER ROLE davila_app WITH LOGIN PASSWORD '${clave.replaceAll("'", "''")}'`);
      console.log("✔ davila_app puede iniciar sesión (contraseña actualizada)");
    } else {
      console.log("ℹ No se cambió la contraseña. Define APP_DB_PASSWORD en la terminal si necesitas fijarla.");
    }
  } finally {
    await sql.end();
  }
}

main().catch((e) => {
  console.error("✖", e instanceof Error ? e.message : e);
  process.exit(1);
});
