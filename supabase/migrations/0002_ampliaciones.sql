-- DavilaBarber · Migración 0002 · Ampliaciones sobre el esquema base (0001)
-- Agrega lo mínimo para: roles del personal, sesiones de reserva, idempotencia,
-- versión de la cita, deduplicación de eventos de WhatsApp anteriores a una cita,
-- mensajes sin cita, cola de envíos con reintentos, límites de solicitudes y auditoría.
-- Es idempotente: puede ejecutarse sobre una instalación previa sin perder datos.
-- No contiene contraseñas, credenciales ni datos de clientes.
BEGIN;
SET LOCAL search_path = barberia, public, extensions, pg_catalog;

-- ---------------------------------------------------------------------------
-- Catálogo: contacto de la sede y desactivación sin borrar historial
-- ---------------------------------------------------------------------------
ALTER TABLE sedes ADD COLUMN IF NOT EXISTS telefono_contacto text;
ALTER TABLE sedes ADD COLUMN IF NOT EXISTS mapa_url text;
ALTER TABLE sedes ADD COLUMN IF NOT EXISTS activa boolean NOT NULL DEFAULT true;
ALTER TABLE servicios ADD COLUMN IF NOT EXISTS activo boolean NOT NULL DEFAULT true;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'sedes_telefono_valido'
                 AND conrelid = 'barberia.sedes'::regclass) THEN
    ALTER TABLE barberia.sedes ADD CONSTRAINT sedes_telefono_valido
      CHECK (telefono_contacto IS NULL OR telefono_contacto ~ '^[+][1-9][0-9]{6,14}$');
  END IF;
END $$;

-- ---------------------------------------------------------------------------
-- Clientes atendidos en el local sin número de WhatsApp verificado.
-- clientes.whatsapp solo guarda remitentes verificados por el webhook.
-- Un teléfono dictado en el local va a telefono_contacto y no habilita mensajes.
-- ---------------------------------------------------------------------------
ALTER TABLE clientes ADD COLUMN IF NOT EXISTS origen text NOT NULL DEFAULT 'whatsapp';
ALTER TABLE clientes ADD COLUMN IF NOT EXISTS telefono_contacto text;
ALTER TABLE clientes ADD COLUMN IF NOT EXISTS creado_en timestamptz NOT NULL DEFAULT now();
ALTER TABLE clientes ALTER COLUMN whatsapp DROP NOT NULL;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'clientes_origen_valido'
                 AND conrelid = 'barberia.clientes'::regclass) THEN
    ALTER TABLE barberia.clientes ADD CONSTRAINT clientes_origen_valido CHECK (
      (origen = 'whatsapp' AND whatsapp IS NOT NULL) OR (origen = 'local' AND whatsapp IS NULL));
  END IF;
END $$;
CREATE INDEX IF NOT EXISTS clientes_nombre ON clientes (lower(nombre));

-- ---------------------------------------------------------------------------
-- Enlaces: alcance «reserva» (nueva cita) o «gestion» (cancelar/mover una cita).
-- ---------------------------------------------------------------------------
ALTER TABLE enlaces_reserva ADD COLUMN IF NOT EXISTS alcance text NOT NULL DEFAULT 'reserva';
ALTER TABLE enlaces_reserva ADD COLUMN IF NOT EXISTS cita_id bigint REFERENCES citas(id);
ALTER TABLE enlaces_reserva ADD COLUMN IF NOT EXISTS creado_en timestamptz NOT NULL DEFAULT now();

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'enlaces_alcance_valido'
                 AND conrelid = 'barberia.enlaces_reserva'::regclass) THEN
    ALTER TABLE barberia.enlaces_reserva ADD CONSTRAINT enlaces_alcance_valido CHECK (
      (alcance = 'reserva' AND cita_id IS NULL) OR (alcance = 'gestion' AND cita_id IS NOT NULL));
  END IF;
END $$;
CREATE INDEX IF NOT EXISTS enlaces_cliente ON enlaces_reserva (cliente_id, creado_en DESC);

-- ---------------------------------------------------------------------------
-- Citas: versión (invalida botones antiguos), origen y fecha de cambio.
-- ---------------------------------------------------------------------------
ALTER TABLE citas ADD COLUMN IF NOT EXISTS version integer NOT NULL DEFAULT 1;
ALTER TABLE citas ADD COLUMN IF NOT EXISTS origen text NOT NULL DEFAULT 'web';
ALTER TABLE citas ADD COLUMN IF NOT EXISTS actualizada_en timestamptz NOT NULL DEFAULT now();

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'citas_origen_valido'
                 AND conrelid = 'barberia.citas'::regclass) THEN
    ALTER TABLE barberia.citas ADD CONSTRAINT citas_origen_valido CHECK (origen IN ('web','local'));
  END IF;
END $$;
CREATE INDEX IF NOT EXISTS citas_barbero_inicio ON citas (barbero_id, inicio);

-- Transiciones de estado permitidas:
--   agendada   → confirmada | cancelada | atendida* | no_asistio*
--   confirmada → cancelada | atendida* | no_asistio*
--   confirmada → agendada solo por reprogramación explícita (sube la versión)
--   (*) solo cuando ya llegó la hora de inicio.
-- cancelada, atendida y no_asistio son terminales.
CREATE OR REPLACE FUNCTION validar_transicion() RETURNS trigger LANGUAGE plpgsql
SET search_path = pg_catalog, barberia AS $$
DECLARE
  reprograma boolean := (NEW.horario_id, NEW.inicio) IS DISTINCT FROM (OLD.horario_id, OLD.inicio);
BEGIN
  IF OLD.estado IN ('cancelada','atendida','no_asistio') THEN
    IF NEW IS DISTINCT FROM OLD THEN
      RAISE EXCEPTION 'La cita está en un estado terminal (%)', OLD.estado USING ERRCODE = 'P0002';
    END IF;
    RETURN NEW;
  END IF;
  IF reprograma THEN
    IF NEW.version <= OLD.version THEN
      RAISE EXCEPTION 'Una reprogramación debe subir la versión' USING ERRCODE = 'P0002';
    END IF;
    IF NEW.estado <> 'agendada' THEN
      RAISE EXCEPTION 'Una cita reprogramada vuelve a quedar agendada' USING ERRCODE = 'P0002';
    END IF;
    IF NEW.inicio <= now() THEN
      RAISE EXCEPTION 'La cita debe ser futura' USING ERRCODE = 'P0002';
    END IF;
  ELSIF NEW.estado IS DISTINCT FROM OLD.estado THEN
    IF NOT (
      (OLD.estado = 'agendada' AND NEW.estado IN ('confirmada','cancelada','atendida','no_asistio')) OR
      (OLD.estado = 'confirmada' AND NEW.estado IN ('cancelada','atendida','no_asistio'))
    ) THEN
      RAISE EXCEPTION 'Cambio de estado no permitido: % → %', OLD.estado, NEW.estado USING ERRCODE = 'P0002';
    END IF;
    IF NEW.estado IN ('atendida','no_asistio') AND now() < OLD.inicio THEN
      RAISE EXCEPTION 'Solo se registra asistencia después de la hora de inicio' USING ERRCODE = 'P0002';
    END IF;
  END IF;
  NEW.actualizada_en := now();
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS comprobar_transicion ON citas;
CREATE TRIGGER comprobar_transicion BEFORE UPDATE ON citas
  FOR EACH ROW EXECUTE FUNCTION validar_transicion();

-- La función original no distinguía el alcance del enlace: un enlace de gestión
-- no debe poder crear una cita nueva. Misma firma y mismos permisos del invocador.
CREATE OR REPLACE FUNCTION reservar(p_hash text,p_barbero bigint,p_servicio bigint,
                          p_horario bigint,p_inicio timestamptz)
RETURNS bigint LANGUAGE plpgsql SET search_path = pg_catalog, barberia AS $$
DECLARE persona bigint; nueva bigint;
BEGIN
  UPDATE enlaces_reserva SET usado_en=now()
    WHERE token_hash=p_hash AND usado_en IS NULL AND vence_en>now() AND alcance='reserva'
    RETURNING cliente_id INTO persona;
  IF NOT FOUND THEN RAISE EXCEPTION 'Enlace inválido, vencido o utilizado'; END IF;
  IF p_inicio <= now() THEN RAISE EXCEPTION 'La cita debe ser futura'; END IF;
  INSERT INTO citas(cliente_id,barbero_id,servicio_id,horario_id,inicio)
    VALUES (persona,p_barbero,p_servicio,p_horario,p_inicio) RETURNING id INTO nueva;
  INSERT INTO mensajes_whatsapp(cita_id,tipo) VALUES (nueva,'solicitud');
  RETURN nueva;
END $$;
REVOKE ALL ON FUNCTION reservar(text,bigint,bigint,bigint,timestamptz) FROM PUBLIC;

-- ---------------------------------------------------------------------------
-- Cola de envío sobre mensajes_whatsapp (mensajes ligados a una cita)
-- ---------------------------------------------------------------------------
ALTER TABLE mensajes_whatsapp ADD COLUMN IF NOT EXISTS intentos integer NOT NULL DEFAULT 0;
ALTER TABLE mensajes_whatsapp ADD COLUMN IF NOT EXISTS proximo_intento timestamptz NOT NULL DEFAULT now();
ALTER TABLE mensajes_whatsapp ADD COLUMN IF NOT EXISTS bloqueado_hasta timestamptz;
ALTER TABLE mensajes_whatsapp ADD COLUMN IF NOT EXISTS ultimo_error text;
ALTER TABLE mensajes_whatsapp ADD COLUMN IF NOT EXISTS enviado_en timestamptz;
ALTER TABLE mensajes_whatsapp ADD COLUMN IF NOT EXISTS incierto boolean NOT NULL DEFAULT false;
ALTER TABLE mensajes_whatsapp ADD COLUMN IF NOT EXISTS version_cita integer;
ALTER TABLE mensajes_whatsapp ADD COLUMN IF NOT EXISTS actualizado_en timestamptz NOT NULL DEFAULT now();
CREATE INDEX IF NOT EXISTS mensajes_pendientes ON mensajes_whatsapp (proximo_intento)
  WHERE estado = 'pendiente' AND tipo <> 'respuesta';

-- ---------------------------------------------------------------------------
-- Mensajes salientes sin cita (menú, enlace, ubicaciones, ayuda, pedir nombre).
-- El enlace se genera al enviar: aquí nunca se guarda el token.
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS mensajes_salida (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  destino text NOT NULL CHECK (destino ~ '^[+][1-9][0-9]{6,14}$'),
  cliente_id bigint REFERENCES clientes(id),
  tipo text NOT NULL CHECK (tipo IN ('menu','enlace_reserva','enlace_gestion','elegir_cita',
                                     'ubicaciones','ayuda','pedir_nombre','texto')),
  datos jsonb NOT NULL DEFAULT '{}'::jsonb,
  estado text NOT NULL DEFAULT 'pendiente'
    CHECK (estado IN ('pendiente','enviado','recibido','fallido')),
  id_externo text UNIQUE,
  intentos integer NOT NULL DEFAULT 0,
  proximo_intento timestamptz NOT NULL DEFAULT now(),
  bloqueado_hasta timestamptz,
  ultimo_error text,
  incierto boolean NOT NULL DEFAULT false,
  enviado_en timestamptz,
  creado_en timestamptz NOT NULL DEFAULT now(),
  actualizado_en timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS salida_pendientes ON mensajes_salida (proximo_intento) WHERE estado = 'pendiente';

-- ---------------------------------------------------------------------------
-- Eventos entrantes de WhatsApp: deduplicación persistente, también antes de una cita.
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS eventos_whatsapp (
  id_evento text PRIMARY KEY,
  tipo text NOT NULL CHECK (tipo IN ('mensaje','estado')),
  recibido_en timestamptz NOT NULL DEFAULT now(),
  resultado text
);

-- Estado de la conversación por remitente verificado (nombre pendiente, ayuda, ventana de 24 h).
CREATE TABLE IF NOT EXISTS conversaciones (
  whatsapp text PRIMARY KEY CHECK (whatsapp ~ '^[+][1-9][0-9]{6,14}$'),
  estado text NOT NULL DEFAULT 'inicio' CHECK (estado IN ('inicio','esperando_nombre')),
  ultimo_entrante_en timestamptz NOT NULL DEFAULT now(),
  ayuda_solicitada_en timestamptz,
  ayuda_atendida_en timestamptz
);

-- ---------------------------------------------------------------------------
-- Sesiones de reserva: el token del enlace se canjea por POST por esta sesión.
-- Se guarda solo el HMAC del identificador de la cookie.
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS sesiones_reserva (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  sesion_hash text NOT NULL UNIQUE CHECK (sesion_hash ~ '^[0-9a-f]{64}$'),
  enlace_id bigint NOT NULL REFERENCES enlaces_reserva(id),
  cita_id bigint REFERENCES citas(id),
  creada_en timestamptz NOT NULL DEFAULT now(),
  vence_en timestamptz NOT NULL
);
CREATE INDEX IF NOT EXISTS sesiones_enlace ON sesiones_reserva (enlace_id);

-- Idempotencia: un reintento con la misma clave devuelve la cita ya creada.
CREATE TABLE IF NOT EXISTS solicitudes_reserva (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  sesion_id bigint NOT NULL REFERENCES sesiones_reserva(id),
  clave uuid NOT NULL,
  huella text NOT NULL CHECK (huella ~ '^[0-9a-f]{64}$'),
  cita_id bigint NOT NULL REFERENCES citas(id),
  creada_en timestamptz NOT NULL DEFAULT now(),
  UNIQUE (sesion_id, clave)
);

-- ---------------------------------------------------------------------------
-- Personal: perfil interno ligado a auth.users.id de Supabase. El rol lo asigna
-- un administrador desde un entorno autorizado; nunca el propio usuario.
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS perfiles (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  auth_user_id uuid NOT NULL UNIQUE,
  nombre text NOT NULL,
  rol text NOT NULL CHECK (rol IN ('admin','barbero')),
  barbero_id bigint REFERENCES barberos(id),
  activo boolean NOT NULL DEFAULT true,
  creado_en timestamptz NOT NULL DEFAULT now(),
  CHECK (rol = 'admin' OR barbero_id IS NOT NULL)
);

-- En Supabase, enlazar con auth.users. En un PostgreSQL de pruebas sin Auth se omite.
DO $$ BEGIN
  IF to_regclass('auth.users') IS NOT NULL AND NOT EXISTS (
       SELECT 1 FROM pg_constraint WHERE conname = 'perfiles_auth_user_fk'
       AND conrelid = 'barberia.perfiles'::regclass) THEN
    ALTER TABLE barberia.perfiles ADD CONSTRAINT perfiles_auth_user_fk
      FOREIGN KEY (auth_user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
  END IF;
END $$;

-- Límites de solicitudes persistentes (ventanas fijas).
CREATE TABLE IF NOT EXISTS limites_solicitudes (
  clave text NOT NULL,
  ventana timestamptz NOT NULL,
  contador integer NOT NULL DEFAULT 0,
  PRIMARY KEY (clave, ventana)
);

-- Auditoría sin datos personales en el detalle.
CREATE TABLE IF NOT EXISTS auditoria (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  actor text NOT NULL CHECK (actor IN ('cliente','personal','sistema')),
  actor_id text,
  accion text NOT NULL,
  entidad text NOT NULL,
  entidad_id text,
  detalle jsonb NOT NULL DEFAULT '{}'::jsonb,
  creado_en timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS auditoria_entidad ON auditoria (entidad, entidad_id);

-- Ajustes del entorno. «entorno» = 'pruebas' | 'produccion' lo fija scripts/marcar-entorno.ts.
CREATE TABLE IF NOT EXISTS ajustes (
  clave text PRIMARY KEY,
  valor text NOT NULL,
  actualizado_en timestamptz NOT NULL DEFAULT now()
);

-- Transcripción del simulador de WhatsApp (solo bases de prueba con WHATSAPP_MODE=simulator).
CREATE TABLE IF NOT EXISTS simulador_mensajes (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  whatsapp text NOT NULL,
  direccion text NOT NULL CHECK (direccion IN ('entrante','saliente')),
  contenido jsonb NOT NULL,
  creado_en timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS simulador_chat ON simulador_mensajes (whatsapp, id);

REVOKE ALL ON ALL TABLES IN SCHEMA barberia FROM PUBLIC;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA barberia FROM PUBLIC;
COMMIT;
