CREATE POLICY "aprova_materials_published_read"
ON storage.objects
FOR SELECT
TO anon, authenticated
USING (
  bucket_id = 'aprova-materiais'
  AND EXISTS (
    SELECT 1
    FROM public.materials AS material
    WHERE material.storage_path = storage.objects.name
      AND material.is_published = true
  )
);