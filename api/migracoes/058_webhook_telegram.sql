-- Canal Telegram: adiciona tipo e destino em webhooks.
-- tipo distingue webhook HTTP comum ('webhook') do canal Telegram ('telegram').
-- destino guarda o chat_id do Telegram (nulo nos webhooks comuns).
ALTER TABLE webhooks
  ADD COLUMN IF NOT EXISTS tipo text NOT NULL DEFAULT 'webhook'
    CHECK (tipo IN ('webhook', 'telegram'));

ALTER TABLE webhooks
  ADD COLUMN IF NOT EXISTS destino text;
