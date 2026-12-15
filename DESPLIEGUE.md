# Guía de despliegue · DavilaBarber

Paso a paso para Windows (PowerShell). Cada etapa termina con una **comprobación**: no pases a la
siguiente si falla. Nada de esta guía publica, contrata ni envía mensajes por sí solo: cada acción la
ejecutas tú, con tus cuentas.

**Reglas que no cambian en ninguna etapa**

- Los secretos van en `.env.local` (tu equipo) o en la configuración de Vercel. Nunca en Git, en el
  chat, en capturas ni en migraciones. Ninguna clave privada lleva el prefijo `NEXT_PUBLIC_`.
- La app **no** usa `service_role`. En Vercel se conecta con el rol `davila_app`.
- Las migraciones se ejecutan **a mano desde tu equipo**, nunca durante el build de Vercel.
- El simulador solo existe en local y en Preview aislada; en producción responde 404.
- Nunca se envían mensajes reales a números `+5190000xxxx` (son de demostración).
- Revertir la web en Vercel **no** revierte la base de datos.

---

## A. Preparar tu equipo

1. Instala **Node.js 22 LTS** (nodejs.org), **Git** y, para desarrollo y pruebas, **PostgreSQL 16**
   (instalador de EDB; recuerda la clave del usuario `postgres`).
2. Abre PowerShell en la carpeta del proyecto y verifica:

   ```powershell
   node -v
   ```

   Debe mostrar `v22.x`.
3. Instala dependencias y el navegador de pruebas:

   ```powershell
   npm install
   ```

   ```powershell
   npx playwright install chromium
   ```

4. Crea `.env.local` desde la plantilla y complétalo para tu PostgreSQL local (ver README):

   ```powershell
   Copy-Item .env.example .env.local
   ```

   Para generar `SESSION_SECRET` (48 bytes aleatorios):

   ```powershell
   [Convert]::ToBase64String([System.Security.Cryptography.RandomNumberGenerator]::GetBytes(48))
   ```

5. Crea la base local y prepárala. Ejecuta los comandos **uno por uno** y revisa que cada uno termine con ✔:

   ```powershell
   & "C:\Program Files\PostgreSQL\16\bin\createdb.exe" -U postgres davila_dev
   ```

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

**Comprobación A** — todo debe pasar:

```powershell
npm run typecheck
```

```powershell
npm run lint
```

```powershell
npm test
```

```powershell
npm run test:e2e
```

Luego `npm run dev` y prueba una reserva completa en <http://localhost:3000/demo/chat>.

> `npm test` crea y borra su propia base `davila_test` en tu PostgreSQL local. Si tu superusuario no es
> `postgres:postgres`, define antes `$env:TEST_PG_SERVER = "postgres://postgres:<clave>@127.0.0.1:5432"`.

---

## B. Supabase (base de datos, Auth del personal y fotos)

Recomendado: **dos proyectos** — uno de **pruebas** (para Preview) y otro de **producción**. Elige la
región más cercana a Lima que ofrezca Supabase (por ejemplo, São Paulo) y usa la misma zona cercana
para las funciones de Vercel.

### B1. Conexiones

En el panel del proyecto, botón **Connect**. Necesitas dos cadenas:

| Uso | Cadena | Dónde se guarda |
|---|---|---|
| Migraciones y scripts (tu equipo) | **Direct connection** o **Session pooler** (puerto 5432), usuario `postgres` | Solo en tu `.env.local` como `DATABASE_ADMIN_URL` |
| La aplicación (Vercel) | **Transaction pooler** (puerto 6543), cambiando el usuario `postgres` por `davila_app` (en el pooler el usuario lleva el sufijo del proyecto: `davila_app.<project-ref>`) | Vercel → `DATABASE_URL` |

> Verifica el formato exacto en la pantalla **Connect** de tu proyecto: copia la cadena del
> Transaction pooler y reemplaza solo el usuario y la contraseña.

### B2. Esquema, permisos y marca de entorno

En PowerShell, apunta temporalmente los scripts al proyecto de Supabase (no edites `.env.local` de
desarrollo si no quieres):

```powershell
$env:DATABASE_ADMIN_URL = "<cadena directa o session pooler, usuario postgres>"
```

```powershell
$env:APP_DB_PASSWORD = "<clave larga y aleatoria para davila_app>"
```

```powershell
npm run db:migrate -- --estado
```

```powershell
npm run db:migrate
```

```powershell
npm run db:permisos
```

- Proyecto de **pruebas**:

  ```powershell
  npm run db:entorno -- pruebas
  ```

  ```powershell
  npm run db:seed
  ```

- Proyecto de **producción** (sin datos de demostración; esta marca no se puede revertir con el script):

  ```powershell
  npm run db:entorno -- produccion
  ```

Al terminar, cierra la ventana de PowerShell (o `Remove-Item Env:DATABASE_ADMIN_URL, Env:APP_DB_PASSWORD`).

Notas:
- `0001_barberia_reservas.sql` es el anexo original sin cambios. Si tu base **ya** tenía ese esquema,
  `db:migrate` lo detecta, lo registra como aplicado y sigue con `0002`.
- La contraseña de `davila_app` solo existe en tu variable temporal y en Vercel. No queda en ningún archivo.

### B3. Storage (fotos de barberos y servicios)

En **SQL Editor**, pega y ejecuta el contenido de `supabase/supabase-only/storage_catalogo.sql`.
Crea el bucket público `catalogo` (JPEG/PNG/WebP, máx. 2 MB) y permite subir/cambiar/borrar solo a
administradores del panel. Las imágenes del catálogo son públicas; **no** subas allí datos de clientes.

### B4. Auth del personal

1. **Authentication → URL Configuration**: *Site URL* = tu dominio (`https://…`). En *Redirect URLs*
   agrega `https://<tu-dominio>/auth/confirm` (y, para Preview, la URL fija de tu entorno de pruebas).
2. Desactiva el registro público (opción *Allow new users to sign up*): el personal se crea a mano.
3. **Authentication → Users → Add user**: crea cada cuenta del personal con correo y contraseña.
4. Copia el **UUID** del usuario y vincúlalo (con `DATABASE_ADMIN_URL` apuntando al proyecto):

   ```powershell
   npm run admin:crear -- <uuid> "Nombre Apellido" admin
   ```

   Para un barbero (solo verá sus citas), usa su `barbero_id` (visible en el panel, sección Barberos):

   ```powershell
   npm run admin:crear -- <uuid> "Brayan" barbero <barbero_id>
   ```

**Comprobación B**: `npm run db:migrate -- --estado` muestra `0001` y `0002` como aplicadas y
«btree_gist activa». En **Table Editor** existe el esquema `barberia`.

---

## C. Repositorio

1. Crea un repositorio **privado** en GitHub (o tu proveedor) desde su sitio web.
2. Antes del primer commit, revisa que `.gitignore` excluye `.env*`, `.next`, `node_modules`,
   `test-results` y `playwright-report`:

   ```powershell
   git init
   ```

   ```powershell
   git add .
   ```

   ```powershell
   git status
   ```

   En la lista **no** debe aparecer `.env.local`.
3. Haz el commit y súbelo a tu repositorio. No sobrescribas ramas remotas existentes (`--force`).

**Comprobación C**: en la web del repositorio no existe ningún archivo `.env*` salvo `.env.example`.

---

## D. Vercel

1. **Add New → Project** e importa el repositorio. Vercel detecta Next.js; deja el *Build Command*
   por defecto (`next build`). **No** agregues migraciones al build. La versión de Node sale de
   `package.json` (`22.x`).
2. **Settings → Environment Variables**. Carga cada variable en su entorno:

   | Variable | Preview (pruebas) | Production |
   |---|---|---|
   | `NEXT_PUBLIC_SUPABASE_URL` / `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | proyecto de pruebas | proyecto de producción |
   | `DATABASE_URL` | Transaction pooler de pruebas con `davila_app` | Transaction pooler de producción con `davila_app` |
   | `APP_URL` | URL fija de tu entorno de pruebas | `https://<tu-dominio>` |
   | `SESSION_SECRET` | aleatorio (distinto) | aleatorio (distinto) |
   | `WHATSAPP_MODE` | `simulator` | `off` hasta completar la etapa E, luego `cloud` |
   | `WHATSAPP_*` (Meta) | vacías | ver etapa E |
   | `RESERVATION_LINK_TTL_MINUTES` | `20` | `20` |
   | `CRON_SECRET` | opcional | aleatorio |

   **No** cargues `DATABASE_ADMIN_URL` ni `APP_DB_PASSWORD` en Vercel.
3. **Settings → Functions**: elige como región la más cercana a tu base de Supabase.
4. **Deployment Protection**: deja protegidas las Preview; el simulador solo debe verlo tu equipo.
5. Despliega. `vercel.json` programa `/api/cron/whatsapp` una vez al día como respaldo de la cola
   (los planes gratuitos solo permiten una ejecución diaria). Vercel envía `Authorization: Bearer
   <CRON_SECRET>` automáticamente si definiste `CRON_SECRET`.
6. Dominio propio: **Settings → Domains**. Después actualiza `APP_URL` y las URLs de Supabase Auth.

**Comprobación D** (Preview):
- `/` carga; `/demo/chat` permite una reserva completa contra la base de **pruebas**.
- `/admin` redirige a `/admin/login`; con un usuario creado en B4 entras y ves la agenda.
- En Production, `/demo/chat` y `/api/demo/chat` responden **404**.

---

## E. WhatsApp Cloud API (Meta)

Requiere una cuenta de Meta Business y un número que no esté usando la app de WhatsApp normal.

1. En **developers.facebook.com** crea una app de tipo *Business* y agrega el producto **WhatsApp**.
2. En **WhatsApp → API Setup** anota el **Phone number ID**. Para producción crea un **token
   permanente** con un *System User* de Meta Business (permisos `whatsapp_business_messaging` y
   `whatsapp_business_management`); el token temporal de la pantalla dura poco.
3. En **App settings → Basic** copia el **App secret**.
4. En Vercel (Production) carga:

   ```
   WHATSAPP_BUSINESS_NUMBER   = +51…           (número del negocio, E.164)
   WHATSAPP_PHONE_NUMBER_ID   = …
   WHATSAPP_ACCESS_TOKEN      = …              (token permanente)
   WHATSAPP_APP_SECRET        = …
   WHATSAPP_VERIFY_TOKEN      = <texto aleatorio que tú eliges>
   WHATSAPP_GRAPH_VERSION     = vNN.N          (la versión vigente que muestra Meta)
   ```

   y redepliega. Mientras falte cualquiera, la app trata el modo `cloud` como `off` y lo indica en el panel.
5. En **WhatsApp → Configuration → Webhook**: *Callback URL* = `https://<tu-dominio>/api/whatsapp/webhook`,
   *Verify token* = el mismo `WHATSAPP_VERIFY_TOKEN`. Pulsa verificar y suscribe el campo **messages**.
6. Crea y envía a aprobación estas **plantillas** (categoría *Utility*, idioma **Spanish (es)**). Se
   usan solo cuando han pasado más de 24 h desde el último mensaje del cliente:

   **`davila_confirmar_cita`** — cuerpo con 4 variables y un botón de respuesta rápida «Confirmado»:
   ```
   ¡Hola, {{1}}! Tu cita en DavilaBarber quedó agendada:
   📅 {{2}}
   💈 {{3}}
   📍 {{4}}
   Toca «Confirmado» para confirmar tu asistencia.
   ```
   **`davila_cambio_cita`** — mismas 4 variables y el mismo botón «Confirmado»:
   ```
   {{1}}, tu cita en DavilaBarber cambió. Nuevos datos:
   📅 {{2}}
   💈 {{3}}
   📍 {{4}}
   Toca «Confirmado» para confirmar tu asistencia.
   ```
   **`davila_cancelacion_cita`** — 2 variables, sin botones:
   ```
   {{1}}, tu cita en DavilaBarber del {{2}} fue cancelada y el horario quedó libre. Escríbenos si quieres una nueva.
   ```
   Si Meta cambia el texto o rechaza una plantilla, ajusta los nombres/variables en
   `lib/whatsapp/contenido.ts` (las variables se envían en ese orden).
7. Primero prueba con el **número de prueba** de Meta y destinatarios agregados en API Setup. Cuando
   todo funcione, cambia `WHATSAPP_MODE=cloud` en Production y redepliega.

**Comprobación E**: desde tu propio WhatsApp escribe «Hola» al número del negocio → recibes el menú →
«Agendar cita» → reservas → recibes el pedido de confirmación → «Confirmado» → recibes la tarjeta PNG.
En `/admin/mensajes` los envíos aparecen como enviados/recibidos y no hay fallidos.

---

## F. Lista final antes de anunciar

- [ ] Sedes, barberos (con foto), servicios, precios y horarios cargados desde `/admin` en **producción**.
- [ ] La base de producción está marcada `produccion` y no tiene datos de demostración.
- [ ] `APP_URL` = dominio final; Supabase Auth tiene ese dominio en Site URL y Redirect URLs.
- [ ] `/demo/chat` → 404 en producción. `/admin` pide inicio de sesión.
- [ ] Un barbero solo ve sus citas; un administrador ve todo.
- [ ] Una reserva real de prueba (tu propio número) llega, se confirma y se cancela desde el enlace.
- [ ] Copia de seguridad: revisa qué ofrece tu plan de Supabase (los planes gratuitos tienen límites y
      pausan proyectos inactivos) y si tu uso comercial requiere un plan de pago en Vercel. Consulta los
      términos y precios vigentes de Supabase, Vercel y Meta (las plantillas de WhatsApp pueden tener costo).

---

## G. Operación y reversión

- **Cambios de código:** cada push genera una Preview; promuévela a producción solo tras probarla. Para
  volver atrás usa *Instant Rollback* o promueve un despliegue anterior en Vercel. Eso **no** deshace
  migraciones: diseña cada migración para que la versión anterior de la web siga funcionando.
- **Nuevas migraciones:** agrega `supabase/migrations/0003_….sql` (idempotente), pruébala en local y
  en el proyecto de pruebas, y aplícala en producción con `npm run db:migrate` desde tu equipo antes
  de promover la web que la necesita.
- **Mensajes:** `/admin/mensajes` muestra la cola. «Reintentar» reenvía fallidos; los «inciertos»
  (Meta no respondió a tiempo) se concilian a mano con «Sí salió / No salió» para no duplicar.
- **Rotar secretos:** cambia el valor en Vercel y redepliega. Para `davila_app`, ejecuta
  `npm run db:permisos` con un nuevo `APP_DB_PASSWORD` y actualiza `DATABASE_URL` en Vercel.
- **Retirar a alguien del personal:** elimina o bloquea su usuario en Supabase Auth, o desactiva su perfil (`UPDATE barberia.perfiles SET activo = false WHERE auth_user_id = '<uuid>'` en el SQL Editor). Sin perfil activo no entra al panel.
