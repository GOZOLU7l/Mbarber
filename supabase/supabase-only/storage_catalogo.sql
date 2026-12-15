-- DavilaBarber · Supabase Storage para el catálogo (solo proyectos Supabase)
-- Ejecutar en el editor SQL de Supabase después de 0002 y de crear el primer administrador.
-- Bucket público SOLO para retratos y fotos de cortes. Los comprobantes con nombres y
-- horas NO se guardan aquí: se generan en el servidor y se envían directo a Meta.
BEGIN;
CREATE SCHEMA IF NOT EXISTS barberia_politicas;
REVOKE ALL ON SCHEMA barberia_politicas FROM PUBLIC;
GRANT USAGE ON SCHEMA barberia_politicas TO authenticated;

-- Devuelve true solo si el usuario autenticado tiene un perfil activo de administrador.
CREATE OR REPLACE FUNCTION barberia_politicas.es_admin() RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog AS $$
  SELECT EXISTS (
    SELECT 1 FROM barberia.perfiles p
    WHERE p.auth_user_id = auth.uid() AND p.activo AND p.rol = 'admin');
$$;
REVOKE ALL ON FUNCTION barberia_politicas.es_admin() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION barberia_politicas.es_admin() TO authenticated;

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('catalogo', 'catalogo', true, 2097152, ARRAY['image/jpeg','image/png','image/webp'])
ON CONFLICT (id) DO UPDATE SET public = true, file_size_limit = 2097152,
  allowed_mime_types = ARRAY['image/jpeg','image/png','image/webp'];

-- Lectura: el bucket es público (URL directa). No se crea política SELECT para
-- impedir listar el contenido. Escritura solo para administradores.
DROP POLICY IF EXISTS "catalogo: admin sube" ON storage.objects;
CREATE POLICY "catalogo: admin sube" ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'catalogo' AND barberia_politicas.es_admin());
DROP POLICY IF EXISTS "catalogo: admin actualiza" ON storage.objects;
CREATE POLICY "catalogo: admin actualiza" ON storage.objects FOR UPDATE TO authenticated
  USING (bucket_id = 'catalogo' AND barberia_politicas.es_admin())
  WITH CHECK (bucket_id = 'catalogo' AND barberia_politicas.es_admin());
DROP POLICY IF EXISTS "catalogo: admin borra" ON storage.objects;
CREATE POLICY "catalogo: admin borra" ON storage.objects FOR DELETE TO authenticated
  USING (bucket_id = 'catalogo' AND barberia_politicas.es_admin());
COMMIT;

-- Comprobación: debe devolver una fila con public = true.
-- SELECT id, public, file_size_limit FROM storage.buckets WHERE id = 'catalogo';
