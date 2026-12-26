INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'aprova-materiais',
  'aprova-materiais',
  false,
  52428800,
  ARRAY['application/pdf', 'video/mp4', 'video/webm', 'video/quicktime']::text[]
);

CREATE POLICY "aprova_materials_admin_select"
ON storage.objects
FOR SELECT
TO authenticated
USING (
  bucket_id = 'aprova-materiais'
  AND (auth.jwt() -> 'app_metadata' ->> 'role') = 'admin'
);

CREATE POLICY "aprova_materials_admin_insert"
ON storage.objects
FOR INSERT
TO authenticated
WITH CHECK (
  bucket_id = 'aprova-materiais'
  AND (auth.jwt() -> 'app_metadata' ->> 'role') = 'admin'
);

CREATE POLICY "aprova_materials_admin_update"
ON storage.objects
FOR UPDATE
TO authenticated
USING (
  bucket_id = 'aprova-materiais'
  AND (auth.jwt() -> 'app_metadata' ->> 'role') = 'admin'
)
WITH CHECK (
  bucket_id = 'aprova-materiais'
  AND (auth.jwt() -> 'app_metadata' ->> 'role') = 'admin'
);

CREATE POLICY "aprova_materials_admin_delete"
ON storage.objects
FOR DELETE
TO authenticated
USING (
  bucket_id = 'aprova-materiais'
  AND (auth.jwt() -> 'app_metadata' ->> 'role') = 'admin'
);