-- Agenda de barbería y confirmación por WhatsApp | PostgreSQL
-- Ejecutar una vez en una base de pruebas, con permiso para crear btree_gist.
-- Crea un esquema privado. No contiene datos reales, credenciales ni llamadas a WhatsApp.
-- Acceso desde el servidor de la aplicación, sin exponer el esquema a clientes anónimos.
BEGIN;
CREATE EXTENSION IF NOT EXISTS btree_gist;
CREATE SCHEMA barberia;
REVOKE ALL ON SCHEMA barberia FROM PUBLIC;
SET LOCAL search_path = barberia, public, extensions, pg_catalog;

CREATE TABLE sedes (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  nombre text NOT NULL,
  direccion text NOT NULL,
  zona_horaria text NOT NULL DEFAULT 'America/Lima'
);
CREATE TABLE barberos (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  sede_id bigint NOT NULL REFERENCES sedes(id),
  nombre text NOT NULL,
  especialidad text,
  foto_url text,
  activo boolean NOT NULL DEFAULT true
);
CREATE TABLE servicios (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  nombre text NOT NULL UNIQUE,
  descripcion text,
  imagen_url text
);
CREATE TABLE barbero_servicio (
  barbero_id bigint NOT NULL REFERENCES barberos(id),
  servicio_id bigint NOT NULL REFERENCES servicios(id),
  precio numeric(10,2) NOT NULL CHECK (precio >= 0),
  duracion_min integer NOT NULL CHECK (duracion_min BETWEEN 1 AND 1440),
  activo boolean NOT NULL DEFAULT true,
  PRIMARY KEY (barbero_id, servicio_id)
);
CREATE TABLE clientes (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  nombre text NOT NULL,
  whatsapp text NOT NULL UNIQUE CHECK (whatsapp ~ '^[+][1-9][0-9]{6,14}$')
);
-- El servidor genera un token aleatorio de alta entropía y guarda su hash SHA-256 hexadecimal.
CREATE TABLE enlaces_reserva (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  cliente_id bigint NOT NULL REFERENCES clientes(id),
  token_hash text NOT NULL UNIQUE CHECK (token_hash ~ '^[0-9a-f]{64}$'),
  vence_en timestamptz NOT NULL,
  usado_en timestamptz
);
-- Turnos con fecha y hora concretas. Para el almuerzo se crean dos tramos separados.
CREATE TABLE horarios (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  barbero_id bigint NOT NULL REFERENCES barberos(id),
  inicio timestamptz NOT NULL,
  fin timestamptz NOT NULL,
  CHECK (inicio < fin),
  UNIQUE (id, barbero_id),
  EXCLUDE USING gist (barbero_id WITH =, tstzrange(inicio,fin,'[)') WITH &&)
);
CREATE TABLE citas (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  cliente_id bigint NOT NULL REFERENCES clientes(id),
  barbero_id bigint NOT NULL,
  servicio_id bigint NOT NULL,
  horario_id bigint NOT NULL,
  inicio timestamptz NOT NULL,
  fin timestamptz NOT NULL,
  precio_acordado numeric(10,2) NOT NULL CHECK (precio_acordado >= 0),
  estado text NOT NULL DEFAULT 'agendada'
    CHECK (estado IN ('agendada','confirmada','cancelada','atendida','no_asistio')),
  creada_en timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (barbero_id, servicio_id) REFERENCES barbero_servicio(barbero_id, servicio_id),
  FOREIGN KEY (horario_id, barbero_id) REFERENCES horarios(id, barbero_id),
  CHECK (inicio < fin),
  -- Dos intervalos pueden tocarse en el extremo, pero nunca superponerse.
  CONSTRAINT sin_cruces EXCLUDE USING gist
    (barbero_id WITH =, tstzrange(inicio,fin,'[)') WITH &&)
    WHERE (estado <> 'cancelada')
);
CREATE INDEX historial_cliente ON citas(cliente_id, inicio DESC);
CREATE INDEX citas_turno ON citas(horario_id);
CREATE TABLE mensajes_whatsapp (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  cita_id bigint NOT NULL REFERENCES citas(id),
  tipo text NOT NULL CHECK (tipo IN ('solicitud','respuesta','comprobante','cambio','cancelacion')),
  id_externo text UNIQUE,
  estado text NOT NULL DEFAULT 'pendiente'
    CHECK (estado IN ('pendiente','enviado','recibido','fallido')),
  creado_en timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX mensajes_cita ON mensajes_whatsapp(cita_id);

-- La base calcula fin y precio. Una simple confirmación conserva la tarifa original.
CREATE FUNCTION validar_cita() RETURNS trigger LANGUAGE plpgsql
SET search_path = pg_catalog, barberia AS $$
DECLARE
  oferta barbero_servicio%ROWTYPE;
  turno horarios%ROWTYPE;
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF (NEW.barbero_id,NEW.servicio_id,NEW.horario_id,NEW.inicio)
       IS NOT DISTINCT FROM (OLD.barbero_id,OLD.servicio_id,OLD.horario_id,OLD.inicio)
       AND NOT (OLD.estado = 'cancelada' AND NEW.estado <> 'cancelada') THEN
      NEW.fin := OLD.fin;
      NEW.precio_acordado := OLD.precio_acordado;
      RETURN NEW;
    END IF;
  END IF;
  SELECT bs.* INTO STRICT oferta FROM barbero_servicio bs
    JOIN barberos b ON b.id = bs.barbero_id
    WHERE bs.barbero_id=NEW.barbero_id AND bs.servicio_id=NEW.servicio_id
      AND bs.activo AND b.activo FOR SHARE OF bs,b;
  SELECT * INTO STRICT turno FROM horarios
    WHERE id=NEW.horario_id AND barbero_id=NEW.barbero_id FOR SHARE;
  NEW.fin := NEW.inicio + make_interval(mins => oferta.duracion_min);
  NEW.precio_acordado := oferta.precio;
  IF NEW.inicio < turno.inicio OR NEW.fin > turno.fin THEN
    RAISE EXCEPTION 'El servicio completo debe caber dentro del turno';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER comprobar_cita BEFORE INSERT OR UPDATE ON citas
  FOR EACH ROW EXECUTE FUNCTION validar_cita();

CREATE FUNCTION validar_turno() RETURNS trigger LANGUAGE plpgsql
SET search_path = pg_catalog, barberia AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM citas WHERE horario_id=OLD.id AND estado <> 'cancelada'
             AND (inicio < NEW.inicio OR fin > NEW.fin)) THEN
    RAISE EXCEPTION 'Reprograma primero las citas que quedan fuera del turno';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER comprobar_turno BEFORE UPDATE ON horarios
  FOR EACH ROW EXECUTE FUNCTION validar_turno();

-- Consultar horas libres en pasos de 30 minutos, ajustables al negocio.
-- Para «cualquier barbero», consultar todos los profesionales habilitados y elegir uno al guardar.
CREATE FUNCTION disponibles(p_barbero bigint,p_servicio bigint,p_dia date)
RETURNS TABLE(horario_id bigint, inicio timestamptz, fin timestamptz, precio numeric)
LANGUAGE sql STABLE SET search_path = pg_catalog, barberia AS $$
  SELECT h.id, t.hora, t.hora + make_interval(mins=>bs.duracion_min), bs.precio
  FROM horarios h
  JOIN barberos b ON b.id=h.barbero_id
  JOIN sedes s ON s.id=b.sede_id
  JOIN barbero_servicio bs ON bs.barbero_id=b.id
  CROSS JOIN LATERAL generate_series(h.inicio,h.fin - make_interval(mins=>bs.duracion_min),
                                     interval '30 minutes') AS t(hora)
  WHERE b.id=p_barbero AND bs.servicio_id=p_servicio AND b.activo AND bs.activo
    AND (t.hora AT TIME ZONE s.zona_horaria)::date=p_dia AND t.hora > now()
    AND NOT EXISTS (SELECT 1 FROM citas c WHERE c.barbero_id=b.id AND c.estado <> 'cancelada'
         AND c.inicio < t.hora + make_interval(mins=>bs.duracion_min) AND c.fin > t.hora)
  ORDER BY t.hora
$$;

-- Al guardar en la web, consumir el enlace y encolar la solicitud en una transacción.
-- Un fallo revierte todo, incluso el consumo del enlace. Si hay cruce (23P01), refrescar horas.
CREATE FUNCTION reservar(p_hash text,p_barbero bigint,p_servicio bigint,
                          p_horario bigint,p_inicio timestamptz)
RETURNS bigint LANGUAGE plpgsql SET search_path = pg_catalog, barberia AS $$
DECLARE persona bigint; nueva bigint;
BEGIN
  UPDATE enlaces_reserva SET usado_en=now()
    WHERE token_hash=p_hash AND usado_en IS NULL AND vence_en>now()
    RETURNING cliente_id INTO persona;
  IF NOT FOUND THEN RAISE EXCEPTION 'Enlace inválido, vencido o utilizado'; END IF;
  IF p_inicio <= now() THEN RAISE EXCEPTION 'La cita debe ser futura'; END IF;
  INSERT INTO citas(cliente_id,barbero_id,servicio_id,horario_id,inicio)
    VALUES (persona,p_barbero,p_servicio,p_horario,p_inicio) RETURNING id INTO nueva;
  INSERT INTO mensajes_whatsapp(cita_id,tipo) VALUES (nueva,'solicitud');
  RETURN nueva;
END $$;

-- El servidor verifica la autenticidad del webhook y obtiene el remitente real
-- y el ID del mensaje entrante. Un evento repetido no genera otro comprobante.
CREATE FUNCTION confirmar(p_cita bigint,p_remitente text,p_evento text)
RETURNS boolean LANGUAGE plpgsql SET search_path = pg_catalog, barberia AS $$
BEGIN
  IF p_evento IS NULL OR btrim(p_evento)='' THEN RAISE EXCEPTION 'Falta el ID del evento'; END IF;
  UPDATE citas c SET estado='confirmada' FROM clientes cl
    WHERE c.id=p_cita AND cl.id=c.cliente_id AND cl.whatsapp=p_remitente
      AND c.estado='agendada' AND c.inicio>now();
  IF NOT FOUND THEN RETURN false; END IF;
  INSERT INTO mensajes_whatsapp(cita_id,tipo,id_externo,estado)
    VALUES(p_cita,'respuesta',p_evento,'recibido');
  INSERT INTO mensajes_whatsapp(cita_id,tipo) VALUES(p_cita,'comprobante');
  RETURN true;
END $$;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA barberia FROM PUBLIC;
COMMIT;

-- Ejemplos para el servidor (sustituir parámetros y usar consultas parametrizadas)
-- SELECT * FROM barberia.disponibles(1,1,CURRENT_DATE+1);
-- SELECT barberia.reservar(:hash, :barbero, :servicio, :turno, :inicio_con_zona);
-- SELECT barberia.confirmar(:cita, :telefono_verificado, :evento_whatsapp);
-- Para anular o reprogramar, validar identidad y permiso antes del UPDATE, y avisar por WhatsApp.
-- La integración externa debe enviar los mensajes pendientes y actualizar su estado e id_externo.
