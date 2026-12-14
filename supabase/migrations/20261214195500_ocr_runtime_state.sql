CREATE TABLE IF NOT EXISTS public.ocr_runtime_state (
  id text PRIMARY KEY CHECK (id = 'global'),
  billing_paused boolean NOT NULL DEFAULT false,
  pause_reason text,
  paused_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO public.ocr_runtime_state (id)
VALUES ('global')
ON CONFLICT (id) DO NOTHING;

ALTER TABLE public.ocr_runtime_state ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.ocr_runtime_state FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.ocr_runtime_state TO service_role;
