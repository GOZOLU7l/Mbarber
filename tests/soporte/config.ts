// Base de datos AISLADA para las pruebas. Se borra y se vuelve a crear en cada ejecución.
// Nunca apuntes estas variables a Supabase ni a producción.
export const BD_PRUEBAS = process.env.TEST_DB_NAME ?? "davila_test";
const servidor = process.env.TEST_PG_SERVER ?? "postgres://postgres:postgres@127.0.0.1:5432";
const claveApp = process.env.TEST_APP_DB_PASSWORD ?? "davila_app_local_dev_pw";

export const URL_SERVIDOR = `${servidor}/postgres`;
export const URL_ADMIN = `${servidor}/${BD_PRUEBAS}`;
export const URL_APP = (() => {
  const u = new URL(URL_ADMIN);
  u.username = "davila_app";
  u.password = claveApp;
  return u.toString();
})();
export const CLAVE_APP = claveApp;

export function esServidorLocal(): boolean {
  const host = new URL(URL_SERVIDOR).hostname;
  return host === "127.0.0.1" || host === "localhost" || host === "::1";
}
