-- ============================================================================
-- Telegram: grupo de destino por cliente (envío de respuestas del ticket)
-- ============================================================================
-- Cada cliente de public.sgh_client apunta a su grupo de Telegram en
-- telegram_chat_id. El chat_id de un grupo suele ser negativo
-- (ej.: -1001234567890), por eso se guarda como varchar.
--
-- telegram_grupo es solo informativo (nombre visible en la UI).
-- Idempotente.
-- ============================================================================

BEGIN;

ALTER TABLE public.sgh_client
  ADD COLUMN IF NOT EXISTS telegram_chat_id varchar(50),
  ADD COLUMN IF NOT EXISTS telegram_grupo   varchar(100);

COMMIT;

-- ============================================================================
-- VERIFICACION
-- ============================================================================
--   SELECT id_client, name, telegram_grupo, telegram_chat_id
--     FROM public.sgh_client
--    WHERE telegram_chat_id IS NOT NULL
--    ORDER BY name;

-- ============================================================================
-- REVERSION
-- ============================================================================
--   ALTER TABLE public.sgh_client
--     DROP COLUMN IF EXISTS telegram_chat_id,
--     DROP COLUMN IF EXISTS telegram_grupo;
-- ============================================================================
