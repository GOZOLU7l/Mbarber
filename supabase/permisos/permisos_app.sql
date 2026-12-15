-- DavilaBarber · Permisos del rol de ejecución de la aplicación
-- Ejecutar con una conexión de administración DESPUÉS de las migraciones.
-- Crea (si falta) el rol davila_app sin facultades de administración y le da
-- solo lo que el servidor necesita. La contraseña NO va aquí: se fija aparte
-- (ver DESPLIEGUE.md, paso A) con ALTER ROLE davila_app WITH LOGIN PASSWORD '...'.
-- Las funciones originales (disponibles, reservar, confirmar) y los disparadores
-- se ejecutan con los permisos del invocador, por eso el rol necesita derechos
-- sobre las tablas que esas funciones leen y escriben (incluido UPDATE para FOR SHARE).
BEGIN;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'davila_app') THEN
    CREATE ROLE davila_app NOLOGIN;
  END IF;
END $$;
ALTER ROLE davila_app NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS INHERIT;
ALTER ROLE davila_app SET search_path = barberia, pg_catalog;
ALTER ROLE davila_app SET statement_timeout = '15s';

REVOKE ALL ON SCHEMA barberia FROM PUBLIC;
GRANT USAGE ON SCHEMA barberia TO davila_app;

-- Lectura general del esquema privado.
GRANT SELECT ON ALL TABLES IN SCHEMA barberia TO davila_app;

-- Catálogo y agenda (el servidor valida el rol del personal en cada operación).
GRANT INSERT, UPDATE ON barberia.sedes, barberia.barberos, barberia.servicios,
  barberia.barbero_servicio, barberia.horarios TO davila_app;
GRANT DELETE ON barberia.horarios TO davila_app;           -- solo turnos sin citas (lo impide la FK)
GRANT INSERT, UPDATE ON barberia.clientes, barberia.citas TO davila_app;
GRANT INSERT, UPDATE ON barberia.enlaces_reserva TO davila_app;
GRANT INSERT, UPDATE ON barberia.mensajes_whatsapp, barberia.mensajes_salida TO davila_app;
GRANT INSERT, UPDATE ON barberia.eventos_whatsapp, barberia.conversaciones TO davila_app;
GRANT INSERT, UPDATE ON barberia.sesiones_reserva, barberia.solicitudes_reserva TO davila_app;
GRANT INSERT, UPDATE, DELETE ON barberia.limites_solicitudes TO davila_app;
GRANT INSERT ON barberia.auditoria TO davila_app;
GRANT INSERT, DELETE ON barberia.simulador_mensajes TO davila_app;   -- solo bases de prueba
-- perfiles y ajustes: solo lectura para la app. Se administran con scripts autorizados.

GRANT USAGE ON ALL SEQUENCES IN SCHEMA barberia TO davila_app;

GRANT EXECUTE ON FUNCTION barberia.disponibles(bigint,bigint,date) TO davila_app;
GRANT EXECUTE ON FUNCTION barberia.reservar(text,bigint,bigint,bigint,timestamptz) TO davila_app;
GRANT EXECUTE ON FUNCTION barberia.confirmar(bigint,text,text) TO davila_app;
COMMIT;
