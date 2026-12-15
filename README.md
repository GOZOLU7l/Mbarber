# DavilaBarber · Reservas por WhatsApp

Aplicación web para que los clientes de **DavilaBarber** (Lima, Perú) agenden su cita en 4 pasos
—barbero, servicio, hora y resumen— a partir de un enlace personal que reciben por WhatsApp, y para
que el personal gestione la agenda desde un panel privado.

- **Web:** Next.js 16 (App Router) + TypeScript estricto + Tailwind CSS 4 + Lucide + Motion.
- **Backend:** Route Handlers y Server Actions en Node.js (Vercel). Sin servidor aparte.
- **Datos:** PostgreSQL de Supabase, esquema privado `barberia`, consultas parametrizadas con `postgres`.
- **Personal:** Supabase Auth (correo y contraseña). Los clientes **no** crean cuenta.
- **WhatsApp:** tres modos — `simulator` (chat de prueba en `/demo/chat`), `cloud` (WhatsApp Cloud API de Meta) y `off`.

> Idioma es-PE, moneda PEN con dos decimales («S/ 35.00»), zona `America/Lima`, horas de 12 h.

---

## Primer arranque local (Windows / PowerShell)

Requisitos: **Node.js 22**, **Git** y un **PostgreSQL 15+ local** (para desarrollo y pruebas;
la extensión `btree_gist` viene incluida en PostgreSQL).

```powershell
npm install
```

```powershell
Copy-Item .env.example .env.local
```

Edita `.env.local` (ver comentarios dentro). Para trabajar en local con el simulador basta con:

```dotenv
DATABASE_ADMIN_URL=postgres://postgres:<tu-clave-postgres>@127.0.0.1:5432/davila_dev
APP_DB_PASSWORD=<elige-una-clave-local>
DATABASE_URL=postgres://davila_app:<la-misma-clave>@127.0.0.1:5432/davila_dev
APP_URL=http://localhost:3000
SESSION_SECRET=<48 caracteres aleatorios>
WHATSAPP_MODE=simulator
```

Crea la base (ajusta la ruta a tu versión de PostgreSQL):

```powershell
& "C:\Program Files\PostgreSQL\16\bin\createdb.exe" -U postgres davila_dev
```

Luego, uno por uno (cada uno debe terminar con ✔):

```powershell
npm run db:migrate
```

```powershell
npm run db:permisos
```

```powershell
npm run db:entorno -- pruebas
```

```powershell
npm run db:seed
```

Arranca:

```powershell
npm run dev
```

Abre <http://localhost:3000/demo/chat> y sigue «Cómo probar una reserva completa».

---

## Cómo probar una reserva completa (sin Meta)

1. En `/demo/chat` elige el cliente simulado (Andrés, Lucía o «sin nombre de perfil»).
2. Toca **«Hola, quiero agendar una cita»**. Si el cliente no tiene nombre, el bot lo pide.
3. En el menú, toca **«Agendar cita»** → llega un enlace personal → toca **«Agendar mi cita»**.
4. En `/reservar`: elige barbero (o «Cualquier barbero»), servicio («Continuar · S/ 35.00»), día y hora, y en el resumen toca **«Agendar mi cita»**.
5. Verás **«¡Listo, Andrés! Tu cita quedó agendada»**. Toca **«Volver a WhatsApp»**.
6. En el chat aparece el pedido de confirmación. Toca **«Confirmado»** → llega la **tarjeta PNG** de la cita.
7. Escribe «Quiero cambiar mi cita» para recibir el enlace de cambio o cancelación.

El simulador usa exactamente la misma lógica que el webhook real (deduplicación, verificación del
remitente, versiones de la cita), pero escribe las respuestas en la base en lugar de enviarlas.
Solo conversa con números de demostración `+5190000xxxx` y **devuelve 404 en producción**.

---

## Scripts

| Comando | Qué hace |
|---|---|
| `npm run dev` | Desarrollo en <http://localhost:3000> |
| `npm run build` / `npm run start` | Compilación y servidor de producción. El build **no** consulta la base ni requiere secretos. |
| `npm run lint` · `npm run typecheck` | ESLint y TypeScript |
| `npm test` | Pruebas unitarias e integración (Vitest) contra una base **local desechable** `davila_test` |
| `npm run test:e2e` | Playwright (390 px y 1440 px) contra `next start` con la base de `.env.local` |
| `npm run db:migrate` | Aplica `supabase/migrations/*.sql` en orden y registra cada una (`--estado` para ver) |
| `npm run db:permisos` | Crea/actualiza el rol `davila_app` con permisos mínimos (y su clave si defines `APP_DB_PASSWORD`) |
| `npm run db:entorno -- pruebas\|produccion` | Marca la base. Una base «produccion» no vuelve a «pruebas». |
| `npm run db:seed` | Datos de demostración (solo en bases «pruebas»; se niega con `VERCEL_ENV=production`) |
| `npm run admin:crear -- <uuid> "Nombre" [admin\|barbero] [barbero_id]` | Vincula un usuario de Supabase Auth al panel |

**Pruebas:** `npm test` necesita un PostgreSQL local con un superusuario. Por defecto usa
`postgres://postgres:postgres@127.0.0.1:5432`; cámbialo con `TEST_PG_SERVER` y la clave de `davila_app`
con `TEST_APP_DB_PASSWORD`. Se niega a correr contra un servidor que no sea local.
Para `npm run test:e2e` instala antes el navegador: `npx playwright install chromium`.

---

## Dónde cambiar la marca

- **Nombre, titular, lema, textos, mensaje inicial de WhatsApp:** `lib/config/marca.ts`
- **Colores:** `app/globals.css` (bloque `@theme`: `--color-noche`, `--color-naranja`, `--color-marfil`…) y `MARCA.colores` en `lib/config/marca.ts` (los usa la tarjeta PNG).
- **Logotipo:** `components/marca/Logo.tsx`
- **Fuentes:** `assets/fonts/` (Barlow Condensed e Inter, licencia OFL; ver `assets/fonts/LICENCIAS.md`).
- **Sedes, barberos, fotos, servicios, precios y horarios:** desde el panel `/admin`.

---

## Estructura

```
app/                  Páginas y API (Route Handlers). Panel en app/admin, API en app/api
components/reserva/   Flujo de 4 pasos, gestión de cita y simulador de chat
components/admin/     Piezas del panel
lib/server/           Lógica del servidor: reservas, disponibilidad, sesiones, panel, errores
lib/whatsapp/         Entrada (webhook), cola persistente de salida, contenido, tarjeta PNG
supabase/migrations/  0001 = anexo SQL original (sin cambios) · 0002 = ampliaciones
supabase/permisos/    Rol de aplicación davila_app (permisos mínimos, sin contraseñas)
supabase/supabase-only/ Políticas de Storage (bucket «catalogo»), solo para Supabase
scripts/              Migraciones, permisos, marca de entorno, demo, alta de personal
tests/                unit · integracion (base real, rol davila_app) · e2e (Playwright)
docs/                 Diagrama actualizado y modelo original
```

Documentos: [DESPLIEGUE.md](DESPLIEGUE.md) (paso a paso A–G) · [docs/DIAGRAMA.md](docs/DIAGRAMA.md) (modelo de datos).

---

## Decisiones de seguridad (resumen)

- **Enlaces:** token aleatorio de 32 bytes; en la base solo su SHA-256. Viaja en el fragmento `#t=…`
  (no llega a registros del servidor), se canjea por `POST` por una cookie HttpOnly/Secure/SameSite=Lax
  y **nunca se consume con un GET**: se consume dentro de la transacción que guarda la cita. Vence a los
  `RESERVATION_LINK_TTL_MINUTES` (20 por defecto).
- **Reserva:** una transacción valida oferta activa, sede, precio y duración presentados, fecha futura y
  cuadrícula de 30 min, y llama a `barberia.reservar`. Las restricciones de exclusión de PostgreSQL
  impiden cruces (`[inicio, fin)`); un choque responde **409**. Idempotencia persistente por sesión y
  clave (`solicitudes_reserva`): un doble clic o un reintento devuelve la misma cita.
- **Estados:** un disparador valida las transiciones (una cita cancelada no revive, la asistencia solo
  se marca después de la hora). Reprogramar sube `version` e invalida botones «Confirmado» anteriores.
- **Webhook:** firma `X-Hub-Signature-256` sobre el cuerpo original, `phone_number_id` verificado,
  deduplicación persistente de eventos, todo guardado antes de responder 200.
- **Mensajes salientes:** cola persistente con reclamo atómico (`FOR UPDATE SKIP LOCKED`), reintentos
  con espera creciente, estado «incierto» para conciliar a mano si Meta no respondió.
- **Base:** la app usa el rol `davila_app` (sin DDL, sin borrar citas). No se usa `service_role`.
- **Privacidad:** las respuestas de disponibilidad no incluyen datos de otros clientes; las páginas
  privadas llevan `noindex` y `no-store`; los enlaces se generan con `APP_URL`, nunca con la cabecera Host.

## Qué se verificó y qué no

Verificado en este entorno (PostgreSQL 16 local, sin Supabase, sin Vercel, sin Meta):
`npm run typecheck`, `npm run lint`, `npm test` (unitarias + integración con el rol `davila_app`),
`npm run build` sin `.env.local` (sin secretos ni base) y `npm run test:e2e` a 390 px y 1440 px.

**No** verificado: despliegue en Vercel, conexión al pooler de Supabase, Supabase Auth/Storage reales,
envío real por WhatsApp Cloud API ni aprobación de plantillas. Sigue [DESPLIEGUE.md](DESPLIEGUE.md) y
las listas de comprobación de cada etapa.
