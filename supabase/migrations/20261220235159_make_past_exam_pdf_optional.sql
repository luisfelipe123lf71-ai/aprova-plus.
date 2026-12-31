ALTER TABLE public.past_exams ALTER COLUMN pdf_storage_path DROP NOT NULL;
ALTER TABLE public.past_exams DROP CONSTRAINT past_exams_pdf_storage_path_check;
ALTER TABLE public.past_exams ADD CONSTRAINT past_exams_pdf_storage_path_check CHECK (pdf_storage_path IS NULL OR (char_length(pdf_storage_path) BETWEEN 1 AND 500 AND pdf_storage_path LIKE 'past-exams/%'));
UPDATE public.past_exams SET pdf_storage_path = NULL, updated_at = now() WHERE id = '43a69b49-bf6d-4bc3-8d43-22051acfba25' AND title = 'Palhano/CE — Agente Administrativo — Prova 02 (TESTE)' AND is_published = false;