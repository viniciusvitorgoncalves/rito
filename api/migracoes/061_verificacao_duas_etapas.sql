-- Verificação em duas etapas (TOTP, RFC 6238), opcional por pessoa. O segredo fica cifrado (src/segredos.js) e só vale
-- depois de confirmado com um código (totp_ativo_em). totp_ultimo_passo impede usar o mesmo código duas vezes.
-- Dos códigos de recuperação fica só o SHA-256; cada um serve uma vez e sai da lista.
ALTER TABLE usuarios ADD COLUMN IF NOT EXISTS totp_cifrado text;
ALTER TABLE usuarios ADD COLUMN IF NOT EXISTS totp_ativo_em timestamptz;
ALTER TABLE usuarios ADD COLUMN IF NOT EXISTS totp_ultimo_passo bigint;
ALTER TABLE usuarios ADD COLUMN IF NOT EXISTS totp_recuperacao text[] NOT NULL DEFAULT '{}';
