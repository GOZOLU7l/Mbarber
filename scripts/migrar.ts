// Aplica las migraciones de supabase/migrations en orden, una sola vez cada una.
// Uso: npm run db:migrate            (aplica lo pendiente)
//      npm run db:migrate -- --estado (solo muestra el estado)
// Nunca se ejecuta durante el build de Vercel.
import { readdirSync, readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import path from "node:path";
import { conexionAdmin, bandera } from "./_comun";

const CARPETA = path.join(process.cwd(), "supabase", "migrations");
const BASE = "0001_barberia_reservas.sql";

const TABLAS_BASE = [
  "sedes", "barberos", "servicios", "barbero_servicio", "clientes",
  "enlaces_reserva", "horarios", "citas", "mensajes_whatsapp",
];
const FUNCIONES_BASE = ["validar_cita", "validar_turno", "disponibles", "reservar", "confirmar"];

async function main() {
  const sql = conexionAdmin();
  try {
    await sql.unsafe(`
      CREATE SCHEMA IF NOT EXISTS davila_meta;
      REVOKE ALL ON SCHEMA davila_meta FROM PUBLIC;
      CREATE TABLE IF NOT EXISTS davila_meta.migraciones (
        nombre text PRIMARY KEY,
        sha256 text NOT NULL,
        modo text NOT NULL,
        aplicada_en timestamptz NOT NULL DEFAULT now()
      );`);

    const archivos = readdirSync(CARPETA).filter((f) => f.endsWith(".sql")).sort();
    const aplicadas = new Map(
      (await sql<{ nombre: string; sha256: string }[]>`SELECT nombre, sha256 FROM davila_meta.migraciones`).map(
        (r) => [r.nombre, r.sha256],
      ),
    );

    if (bandera("estado")) {
      for (const a of archivos) console.log(`${aplicadas.has(a) ? "✔ aplicada " : "· pendiente"}  ${a}`);
      return;
    }

    const [{ existe } = { existe: false }] = await sql<{ existe: boolean }[]>`
      SELECT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = 'barberia') AS existe`;

    for (const archivo of archivos) {
      const contenido = readFileSync(path.join(CARPETA, archivo), "utf8");
      const huella = createHash("sha256").update(contenido).digest("hex");
      const previa = aplicadas.get(archivo);
      if (previa) {
        if (previa !== huella) console.warn(`⚠ ${archivo} cambió desde que se aplicó. No se vuelve a ejecutar.`);
        else console.log(`✔ ${archivo} ya aplicada`);
        continue;
      }

      if (archivo === BASE && existe) {
        // Instalación previa: comparar objetos en vez de volver a crear el esquema.
        const faltantes = await compararBase(sql);
        if (faltantes.length > 0) {
          throw new Error(
            `El esquema barberia ya existe pero le faltan objetos de ${BASE}: ${faltantes.join(", ")}. ` +
              "Revisa la base antes de continuar; no se modificó nada.",
          );
        }
        await sql`INSERT INTO davila_meta.migraciones (nombre, sha256, modo) VALUES (${archivo}, ${huella}, 'previa')`;
        console.log(`✔ ${archivo} ya estaba instalada (se registró sin ejecutar)`);
        continue;
      }

      console.log(`→ Aplicando ${archivo} ...`);
      await sql.unsafe(contenido);
      await sql`INSERT INTO davila_meta.migraciones (nombre, sha256, modo) VALUES (${archivo}, ${huella}, 'ejecutada')`;
      console.log(`✔ ${archivo} aplicada`);
    }

    const [{ btree } = { btree: false }] = await sql<{ btree: boolean }[]>`
      SELECT EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'btree_gist') AS btree`;
    console.log(btree ? "✔ btree_gist activa" : "✖ Falta la extensión btree_gist");
    console.log("Listo. Siguiente paso: npm run db:permisos");
  } finally {
    await sql.end();
  }
}

async function compararBase(sql: ReturnType<typeof conexionAdmin>): Promise<string[]> {
  const faltan: string[] = [];
  const tablas = await sql<{ relname: string }[]>`
    SELECT c.relname FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'barberia' AND c.relkind = 'r'`;
  const t = new Set(tablas.map((r) => r.relname));
  for (const nombre of TABLAS_BASE) if (!t.has(nombre)) faltan.push(`tabla ${nombre}`);
  const funciones = await sql<{ proname: string }[]>`
    SELECT p.proname FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace WHERE n.nspname = 'barberia'`;
  const f = new Set(funciones.map((r) => r.proname));
  for (const nombre of FUNCIONES_BASE) if (!f.has(nombre)) faltan.push(`función ${nombre}`);
  const [{ cruces } = { cruces: false }] = await sql<{ cruces: boolean }[]>`
    SELECT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'sin_cruces'
      AND conrelid = to_regclass('barberia.citas')) AS cruces`;
  if (!cruces) faltan.push("restricción sin_cruces");
  const disparadores = await sql<{ tgname: string }[]>`
    SELECT tgname FROM pg_trigger WHERE tgrelid IN (to_regclass('barberia.citas'), to_regclass('barberia.horarios'))`;
  const d = new Set(disparadores.map((r) => r.tgname));
  for (const nombre of ["comprobar_cita", "comprobar_turno"]) if (!d.has(nombre)) faltan.push(`disparador ${nombre}`);
  return faltan;
}

main().catch((e) => {
  console.error("✖", e instanceof Error ? e.message : e);
  process.exit(1);
});
