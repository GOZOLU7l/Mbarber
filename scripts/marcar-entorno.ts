// Marca la base como «pruebas» o «produccion». La carga de demostración solo corre en «pruebas».
// Uso: npm run db:entorno -- pruebas    |    npm run db:entorno -- produccion
import { conexionAdmin, argumento } from "./_comun";

async function main() {
  const valor = argumento(0);
  if (valor !== "pruebas" && valor !== "produccion") {
    console.error("Indica 'pruebas' o 'produccion'. Ejemplo: npm run db:entorno -- pruebas");
    process.exit(1);
  }
  const sql = conexionAdmin();
  try {
    const [actual] = await sql<{ valor: string }[]>`SELECT valor FROM barberia.ajustes WHERE clave = 'entorno'`;
    if (actual?.valor === "produccion" && valor === "pruebas") {
      throw new Error("Esta base ya está marcada como producción. No se cambia a pruebas desde un script.");
    }
    await sql`
      INSERT INTO barberia.ajustes (clave, valor) VALUES ('entorno', ${valor})
      ON CONFLICT (clave) DO UPDATE SET valor = EXCLUDED.valor, actualizado_en = now()`;
    console.log(`✔ Base marcada como «${valor}»`);
  } finally {
    await sql.end();
  }
}

main().catch((e) => {
  console.error("✖", e instanceof Error ? e.message : e);
  process.exit(1);
});
