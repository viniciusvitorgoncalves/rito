// Verificação em duas etapas: código de 6 dígitos do aplicativo autenticador (TOTP, RFC 6238: SHA-1, 30 s), sem
// dependência nova. O segredo fica cifrado e amarrado à pessoa; cada código e cada código de recuperação vale uma vez.
import crypto from 'node:crypto';
import { query } from './db.js';
import { cifrar, decifrar, CONTEXTO } from './segredos.js';

const ALFABETO = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
const PASSO_S = 30;
const sha = (t) => crypto.createHash('sha256').update(t).digest('hex');

export function base32(bytes) {
  let bits = 0, valor = 0, saida = '';
  for (const b of bytes) {
    valor = (valor << 8) | b; bits += 8;
    while (bits >= 5) { bits -= 5; saida += ALFABETO[(valor >>> bits) & 31]; }
    valor &= (1 << bits) - 1;
  }
  return bits ? saida + ALFABETO[(valor << (5 - bits)) & 31] : saida;
}
function deBase32(texto) {
  let bits = 0, valor = 0;
  const saida = [];
  for (const c of texto) {
    valor = (valor << 5) | ALFABETO.indexOf(c); bits += 5;
    if (bits >= 8) { bits -= 8; saida.push((valor >>> bits) & 255); }
    valor &= (1 << bits) - 1;
  }
  return Buffer.from(saida);
}

export const passoAtual = (agora = Date.now()) => Math.floor(agora / 1000 / PASSO_S);
export function codigoDoPasso(segredo, passo) {
  const contador = Buffer.alloc(8);
  contador.writeBigUInt64BE(BigInt(passo));
  const h = crypto.createHmac('sha1', deBase32(segredo)).update(contador).digest();
  const i = h[h.length - 1] & 15;
  return String((h.readUInt32BE(i) & 0x7fffffff) % 1000000).padStart(6, '0');
}
// passo em que o código vale (aceita um antes e um depois, para relógio de celular adiantado ou atrasado) ou null
function passoDoCodigo(segredo, codigo) {
  const agora = passoAtual();
  for (const passo of [agora, agora - 1, agora + 1]) {
    if (crypto.timingSafeEqual(Buffer.from(codigoDoPasso(segredo, passo)), Buffer.from(codigo))) return passo;
  }
  return null;
}

/** Segredo novo, ainda sem valer (só depois de ativar()). Devolve o que o aplicativo autenticador precisa. */
export async function preparar(u) {
  const segredo = base32(crypto.randomBytes(20));
  const r = await query('UPDATE usuarios SET totp_cifrado = $2, totp_ultimo_passo = NULL WHERE id = $1 AND totp_ativo_em IS NULL',
    [u.id, cifrar(segredo, CONTEXTO.totp(u.conta_id, u.id))]);
  if (!r.rowCount) return null;
  const uri = `otpauth://totp/${encodeURIComponent(`Rito:${u.email}`)}?secret=${segredo}&issuer=Rito`;
  let qr = null; // sem a biblioteca opcional qrcode, a pessoa digita a chave no aplicativo
  try { const q = await import('qrcode'); qr = await (q.toDataURL || q.default.toDataURL)(uri, { margin: 1, width: 220 }); } catch { /* fica a chave */ }
  return { segredo, uri, qr };
}

/** Confere e consome um código do aplicativo (6 dígitos) ou, se permitido, de recuperação. */
export async function conferirCodigo(usuarioId, contaId, bruto, { recuperacao = true } = {}) {
  const codigo = String(bruto ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (/^\d{6}$/.test(codigo)) {
    const u = (await query('SELECT totp_cifrado FROM usuarios WHERE id = $1', [usuarioId])).rows[0];
    const segredo = decifrar(u?.totp_cifrado, CONTEXTO.totp(contaId, usuarioId));
    const passo = segredo ? passoDoCodigo(segredo, codigo) : null;
    if (passo === null) return false;
    // no UPDATE, e não antes: dois envios do mesmo código ao mesmo tempo, só um passa
    return (await query('UPDATE usuarios SET totp_ultimo_passo = $2 WHERE id = $1 AND (totp_ultimo_passo IS NULL OR totp_ultimo_passo < $2)', [usuarioId, passo])).rowCount === 1;
  }
  if (!recuperacao || codigo.length !== 12) return false;
  return (await query('UPDATE usuarios SET totp_recuperacao = array_remove(totp_recuperacao, $2) WHERE id = $1 AND $2 = ANY(totp_recuperacao)', [usuarioId, sha(codigo)])).rowCount === 1;
}

/** Passa a valer. Devolve os códigos de recuperação, que só aparecem agora. */
export async function ativar(usuarioId) {
  const codigos = Array.from({ length: 8 }, () => base32(crypto.randomBytes(8)).slice(0, 12));
  const r = await query('UPDATE usuarios SET totp_ativo_em = now(), totp_recuperacao = $2 WHERE id = $1 AND totp_cifrado IS NOT NULL AND totp_ativo_em IS NULL', [usuarioId, codigos.map(sha)]);
  return r.rowCount ? codigos.map((c) => c.match(/.{4}/g).join('-')) : null;
}

export const desligar = (usuarioId) => query(
  "UPDATE usuarios SET totp_cifrado = NULL, totp_ativo_em = NULL, totp_ultimo_passo = NULL, totp_recuperacao = '{}' WHERE id = $1", [usuarioId]);
