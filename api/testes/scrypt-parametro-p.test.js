// Garante que conferirSenha lê o parâmetro p do hash e o repassa ao scrypt.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { hashSenha, conferirSenha } from '../src/auth.js';

const scryptP = (senha, sal, p) => new Promise((ok, err) =>
  crypto.scrypt(senha, sal, 64, { N: 65536, r: 8, p, maxmem: 160 * 1024 * 1024 }, (e, k) => (e ? err(e) : ok(k))));

test('conferirSenha aceita hash gerado com p=2', async () => {
  const sal = crypto.randomBytes(16);
  const chave = await scryptP('Senha123', sal, 2);
  const hash = `scrypt$65536$8$2$${sal.toString('base64')}$${chave.toString('base64')}`;
  assert.equal(await conferirSenha('Senha123', hash), true);
  assert.equal(await conferirSenha('Errada99', hash), false);
});

test('conferirSenha aceita hash padrão gerado por hashSenha (p=1)', async () => {
  const hash = await hashSenha('Senha123');
  assert.equal(await conferirSenha('Senha123', hash), true);
  assert.equal(await conferirSenha('Errada99', hash), false);
});
