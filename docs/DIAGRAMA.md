# Modelo de datos actualizado · esquema `barberia`

El anexo original (`supabase/migrations/0001_barberia_reservas.sql`, diagrama en
`docs/Modelo_Barberia.pdf`) se conserva **sin cambios**: 9 tablas, restricciones de exclusión
(`btree_gist`), disparadores y las funciones `disponibles`, `reservar` y `confirmar`.
`0002_ampliaciones.sql` agrega columnas y tablas de soporte. Los nombres marcados con ✚ son nuevos.

```mermaid
erDiagram
    sedes ||--o{ barberos : "tiene"
    barberos ||--o{ barbero_servicio : "ofrece"
    servicios ||--o{ barbero_servicio : "se ofrece en"
    barberos ||--o{ horarios : "turnos"
    clientes ||--o{ citas : "agenda"
    barbero_servicio ||--o{ citas : "precio y duración"
    horarios ||--o{ citas : "dentro de"
    clientes ||--o{ enlaces_reserva : "recibe"
    citas |o--o{ enlaces_reserva : "✚ gestión"
    citas ||--o{ mensajes_whatsapp : "solicitud / comprobante / cambio / cancelación"
    enlaces_reserva ||--o{ sesiones_reserva : "✚ se canjea en"
    sesiones_reserva ||--o{ solicitudes_reserva : "✚ idempotencia"
    citas ||--o{ solicitudes_reserva : "✚ resultado"
    clientes |o--o{ mensajes_salida : "✚ destinatario"
    barberos |o--o{ perfiles : "✚ barbero vinculado"

    sedes {
        bigint id PK
        text nombre
        text direccion
        text zona_horaria
        text telefono_contacto "✚"
        text mapa_url "✚"
        boolean activa "✚"
    }
    barberos {
        bigint id PK
        bigint sede_id FK
        text nombre
        text especialidad
        text foto_url
        boolean activo
    }
    servicios {
        bigint id PK
        text nombre UK
        text descripcion
        text imagen_url
        boolean activo "✚"
    }
    barbero_servicio {
        bigint barbero_id PK
        bigint servicio_id PK
        numeric precio
        int duracion_min
        boolean activo
    }
    clientes {
        bigint id PK
        text nombre
        text whatsapp UK "NULL si es cliente del local ✚"
        text origen "✚ whatsapp | local"
        text telefono_contacto "✚ no verificado"
        timestamptz creado_en "✚"
    }
    enlaces_reserva {
        bigint id PK
        bigint cliente_id FK
        text token_hash UK "SHA-256, nunca el token"
        timestamptz vence_en
        timestamptz usado_en
        text alcance "✚ reserva | gestion"
        bigint cita_id FK "✚ solo gestión"
    }
    horarios {
        bigint id PK
        bigint barbero_id FK
        timestamptz inicio
        timestamptz fin "EXCLUDE sin solapes"
    }
    citas {
        bigint id PK
        bigint cliente_id FK
        bigint barbero_id FK
        bigint servicio_id FK
        bigint horario_id FK
        timestamptz inicio
        timestamptz fin "EXCLUDE sin_cruces [inicio,fin)"
        numeric precio_acordado "histórico, no cambia con el catálogo"
        text estado
        int version "✚ sube al reprogramar"
        text origen "✚ web | local"
    }
    mensajes_whatsapp {
        bigint id PK
        bigint cita_id FK
        text tipo
        text id_externo UK
        text estado
        int intentos "✚"
        timestamptz proximo_intento "✚"
        timestamptz bloqueado_hasta "✚ reclamo atómico"
        boolean incierto "✚"
        int version_cita "✚"
    }
    mensajes_salida {
        bigint id PK "✚"
        text destino
        bigint cliente_id FK
        text tipo "menu, enlaces, ayuda, texto…"
        jsonb datos "sin tokens"
        text estado
        int intentos
        boolean incierto
    }
    eventos_whatsapp {
        text id_evento PK "✚ deduplicación persistente"
        text tipo
        text resultado
    }
    conversaciones {
        text whatsapp PK "✚"
        text estado "inicio | esperando_nombre"
        timestamptz ultimo_entrante_en "ventana de 24 h"
        timestamptz ayuda_solicitada_en
    }
    sesiones_reserva {
        bigint id PK "✚"
        text sesion_hash UK "HMAC de la cookie"
        bigint enlace_id FK
        bigint cita_id FK
        timestamptz vence_en
    }
    solicitudes_reserva {
        bigint id PK "✚"
        bigint sesion_id FK
        uuid clave "UNIQUE (sesion_id, clave)"
        text huella "SHA-256 de los datos"
        bigint cita_id FK
    }
    perfiles {
        bigint id PK "✚"
        uuid auth_user_id UK "Supabase Auth"
        text rol "admin | barbero"
        bigint barbero_id FK
        boolean activo
    }
```

Tablas de soporte sin relaciones (✚): `limites_solicitudes` (límite de solicitudes persistente),
`auditoria` (quién hizo qué), `ajustes` (marca `entorno` = pruebas | produccion) y
`simulador_mensajes` (transcripción de `/demo/chat`, solo pruebas).

## Reglas en la base

| Regla | Dónde |
|---|---|
| Sin turnos solapados por barbero | `horarios` · `EXCLUDE USING gist` |
| Sin citas cruzadas (intervalos `[inicio, fin)`, se pueden tocar) | `citas.sin_cruces` → error `23P01` → HTTP 409 |
| La cita cabe en el turno, en la cuadrícula y con la oferta activa | `barberia.disponibles` / `barberia.reservar` + validación del servidor |
| Enlace de un solo uso, vigente y de alcance «reserva» | `barberia.reservar` (✚ filtro `alcance`) |
| Transiciones de estado válidas, versión creciente al reprogramar | ✚ disparador `comprobar_transicion` |
| Confirmación solo por el WhatsApp del cliente | `barberia.confirmar` + verificación de versión en el servidor |

## Flujo de una reserva

```mermaid
sequenceDiagram
    participant C as Cliente (WhatsApp)
    participant W as Webhook / Simulador
    participant Q as Cola persistente
    participant R as /reservar
    participant DB as PostgreSQL
    C->>W: «Hola, quiero agendar una cita»
    W->>DB: evento (dedup) + menú en cola
    Q-->>C: Menú → «Agendar cita»
    W->>DB: enlace_reserva en cola
    Q->>DB: token aleatorio → guarda SHA-256
    Q-->>C: Enlace /reservar#t=…
    C->>R: abre enlace (POST canje → cookie)
    R->>DB: disponibilidad (barberia.disponibles)
    C->>R: «Agendar mi cita»
    R->>DB: transacción: validar + barberia.reservar + idempotencia
    DB-->>R: cita (o 409 si se cruzó)
    Q-->>C: «¡Listo, Andrés! …» + botón Confirmado (cita + versión)
    C->>W: Confirmado
    W->>DB: barberia.confirmar (remitente + versión)
    Q-->>C: Tarjeta PNG (o resumen en texto si falla)
```
