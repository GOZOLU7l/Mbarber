// Carga datos FICTICIOS y reproducibles. Solo en una base marcada como «pruebas».
// Puede repetirse sin duplicar registros. Rechaza producción.
// Uso: npm run db:seed
import { conexionAdmin } from "./_comun";
import { cargarDemo } from "../lib/server/demo-datos";

async function main() {
  if (process.env.VERCEL_ENV === "production") {
    throw new Error("La carga de demostración no se ejecuta en producción.");
  }
  const sql = conexionAdmin();
  try {
    const [ajuste] = await sql<{ valor: string }[]>`SELECT valor FROM barberia.ajustes WHERE clave = 'entorno'`;
    if (ajuste?.valor !== "pruebas") {
      throw new Error(
        "La base no está marcada como «pruebas». Si es una base aislada de pruebas, ejecuta antes: npm run db:entorno -- pruebas",
      );
    }
    const resumen = await cargarDemo(sql);
    console.log(
      `✔ Demo cargada: ${resumen.barberos} barberos, ${resumen.ofertas} ofertas, ${resumen.turnosNuevos} turnos nuevos (14 días, Lima).`,
    );
  } finally {
    await sql.end();
  }
}

main().catch((e) => {
  console.error("✖", e instanceof Error ? e.message : e);
  process.exit(1);
});
