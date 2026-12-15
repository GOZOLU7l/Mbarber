// Datos de demostración compartidos por el script de carga y las pruebas.
// Nombres, dirección y teléfonos son ficticios. Los números +5190000xxxx están
// reservados para demostración y el modo «cloud» se niega a enviarles mensajes.
import type postgres from "postgres";

export const SEDE_DEMO = {
  nombre: "DavilaBarber Demo",
  direccion: "Av. Ejemplo 123, Miraflores, Lima (dirección de demostración)",
  zona: "America/Lima",
  telefono: "+51900000099",
};

export const SERVICIOS_DEMO = [
  { nombre: "Corte clásico", descripcion: "Tijera y máquina, lavado y peinado final." },
  { nombre: "Degradado", descripcion: "Fade a medida con acabado a navaja." },
  { nombre: "Corte y barba", descripcion: "Servicio combinado: corte completo y perfilado de barba." },
  { nombre: "Perfilado de barba", descripcion: "Contorno, rebaje y toalla caliente." },
] as const;

export const BARBEROS_DEMO = [
  {
    nombre: "Brayan",
    especialidad: "Degradados y cortes clásicos",
    ofertas: [
      { servicio: "Corte clásico", precio: "20.00", minutos: 30 },
      { servicio: "Degradado", precio: "25.00", minutos: 45 },
      { servicio: "Corte y barba", precio: "35.00", minutos: 60 },
    ],
  },
  {
    nombre: "Mateo",
    especialidad: "Cortes clásicos",
    ofertas: [{ servicio: "Corte clásico", precio: "15.00", minutos: 30 }],
  },
  {
    nombre: "Carlos",
    especialidad: "Barba y perfilado",
    ofertas: [{ servicio: "Perfilado de barba", precio: "15.00", minutos: 20 }],
  },
] as const;

export async function cargarDemo(sql: postgres.Sql, dias = 14) {
  return sql.begin(async (tx) => {
    let [sede] = await tx<{ id: string }[]>`SELECT id FROM barberia.sedes WHERE nombre = ${SEDE_DEMO.nombre} ORDER BY id LIMIT 1`;
    if (!sede) {
      [sede] = await tx<{ id: string }[]>`
        INSERT INTO barberia.sedes (nombre, direccion, zona_horaria, telefono_contacto)
        VALUES (${SEDE_DEMO.nombre}, ${SEDE_DEMO.direccion}, ${SEDE_DEMO.zona}, ${SEDE_DEMO.telefono})
        RETURNING id`;
    }
    const sedeId = sede!.id;

    const servicioIds = new Map<string, string>();
    for (const s of SERVICIOS_DEMO) {
      const [fila] = await tx<{ id: string }[]>`
        INSERT INTO barberia.servicios (nombre, descripcion) VALUES (${s.nombre}, ${s.descripcion})
        ON CONFLICT (nombre) DO UPDATE SET descripcion = EXCLUDED.descripcion
        RETURNING id`;
      servicioIds.set(s.nombre, fila!.id);
    }

    let ofertas = 0;
    let turnosNuevos = 0;
    for (const b of BARBEROS_DEMO) {
      let [barbero] = await tx<{ id: string }[]>`
        SELECT id FROM barberia.barberos WHERE sede_id = ${sedeId} AND nombre = ${b.nombre} ORDER BY id LIMIT 1`;
      if (!barbero) {
        [barbero] = await tx<{ id: string }[]>`
          INSERT INTO barberia.barberos (sede_id, nombre, especialidad)
          VALUES (${sedeId}, ${b.nombre}, ${b.especialidad}) RETURNING id`;
      }
      for (const o of b.ofertas) {
        await tx`
          INSERT INTO barberia.barbero_servicio (barbero_id, servicio_id, precio, duracion_min)
          VALUES (${barbero!.id}, ${servicioIds.get(o.servicio)!}, ${o.precio}, ${o.minutos})
          ON CONFLICT (barbero_id, servicio_id) DO UPDATE
            SET precio = EXCLUDED.precio, duracion_min = EXCLUDED.duracion_min, activo = true`;
        ofertas++;
      }
      // Lunes a sábado, 9:00–13:00 y 14:00–19:00 en hora de Lima. No duplica tramos existentes.
      const insertados = await tx`
        INSERT INTO barberia.horarios (barbero_id, inicio, fin)
        SELECT ${barbero!.id}, (d::date + t.desde) AT TIME ZONE ${SEDE_DEMO.zona},
               (d::date + t.hasta) AT TIME ZONE ${SEDE_DEMO.zona}
        FROM generate_series((now() AT TIME ZONE ${SEDE_DEMO.zona})::date,
                             (now() AT TIME ZONE ${SEDE_DEMO.zona})::date + (${dias}::int - 1), interval '1 day') d
        CROSS JOIN (VALUES (time '09:00', time '13:00'), (time '14:00', time '19:00')) AS t(desde, hasta)
        WHERE extract(isodow FROM d) BETWEEN 1 AND 6
          AND NOT EXISTS (
            SELECT 1 FROM barberia.horarios h WHERE h.barbero_id = ${barbero!.id}
              AND tstzrange(h.inicio, h.fin, '[)') && tstzrange(
                (d::date + t.desde) AT TIME ZONE ${SEDE_DEMO.zona},
                (d::date + t.hasta) AT TIME ZONE ${SEDE_DEMO.zona}, '[)'))
        RETURNING id`;
      turnosNuevos += insertados.count;
    }
    return { sedeId, barberos: BARBEROS_DEMO.length, ofertas, turnosNuevos };
  });
}
