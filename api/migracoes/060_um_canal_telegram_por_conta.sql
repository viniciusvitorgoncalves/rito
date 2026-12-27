-- Um canal Telegram por escritório, garantido pelo banco (antes só a rota conferia, e dois cadastros
-- ao mesmo tempo passavam). Se já houver dois canais na mesma conta, apague um antes de migrar.
CREATE UNIQUE INDEX IF NOT EXISTS webhooks_um_telegram_por_conta
  ON webhooks (conta_id) WHERE tipo = 'telegram';
