-- Garante no máximo um canal Telegram por escritório.
CREATE UNIQUE INDEX IF NOT EXISTS webhooks_conta_telegram
  ON webhooks (conta_id) WHERE tipo = 'telegram';
