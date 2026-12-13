// Testes do aviso por Telegram: migração 058, módulo telegram.js, rotas de configuração e entrega agrupada.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PGlite } from '@electric-sql/pglite';
import { PGLiteSocketServer } from '@electric-sql/pglite-socket';

const AQUI = path.dirname(fileURLToPath(import.meta.url));
let pglite, socket, servidor, base, fecharBanco;

async function req(metodo, caminho, { corpo, cookie } = {}) {
  const res = await fetch(`${base}${caminho}`, {
    method: metodo,
    headers: {
      ...(corpo !== undefined ? { 'Content-Type': 'application/json' } : {}),
      ...(cookie ? { Cookie: cookie } : {}),
    },
    body: corpo !== undefined ? JSON.stringify(corpo) : undefined,
  });
  const setCookie = res.headers.get('set-cookie');
  const novoCookie = setCookie ? setCookie.split(';')[0] : cookie;
  const dados = await res.json().catch(() => null);
  return { status: res.status, dados, cookie: novoCookie };
}

before(async () => {
  pglite = new PGlite();
  await pglite.exec('CREATE ROLE rito_app NOLOGIN');
  socket = new PGLiteSocketServer({ db: pglite, port: 0, host: '127.0.0.1' });
  await socket.start();
  const porta = socket.server?.address?.().port ?? Number(socket.getServerConn().split(':').pop());
  Object.assign(process.env, {
    CADASTRO_ABERTO: '1',
    DATABASE_URL: `postgres://postgres@127.0.0.1:${porta}/postgres?sslmode=disable`,
    DB_PAPEL: 'rito_app',
    PG_MAX_CONEXOES: '1',
    MONITOR: '0',
    WHATSAPP_PROVEDOR: 'simulador',
    IA_PROVEDOR: 'nenhum',
    RITO_CHAVE_SEGREDOS: 'chave-mestra-de-teste-com-mais-de-32-caracteres-seguros',
  });
  const db = await import('../src/db.js');
  fecharBanco = db.fecharBanco;
  db.abrirBanco();
  const { migrar } = await import('../src/migrar.js');
  await migrar(path.join(AQUI, '..', 'migracoes'));
  const { criarServidor } = await import('../server.js');
  servidor = criarServidor();
  await new Promise((ok) => servidor.listen(0, '127.0.0.1', ok));
  base = `http://127.0.0.1:${servidor.address().port}`;
});

after(async () => {
  if (servidor) await new Promise((ok) => servidor.close(ok));
  if (fecharBanco) await fecharBanco();
  if (socket) await socket.stop();
  if (pglite) await pglite.close();
});

// ---------------------------------------------------------------- Task 1: migração 058
test('migração 058: tipo padrão webhook e CHECK recusa valor desconhecido', async () => {
  const { banco } = await import('../src/db.js');
  const { comConta } = await import('../src/db.js');

  // Cria conta para ter conta_id válido
  const cad = await req('POST', '/api/auth/cadastro', {
    corpo: { escritorio: 'Escritório T1', nome: 'Dono T1', email: 'dono.t1@test.test', senha: 'SenhaForte123' },
  });
  assert.equal(cad.status, 201);
  const cookieDono = cad.cookie;

  const contaId = cad.dados?.conta?.id;
  assert.ok(contaId, 'deve retornar conta_id');

  // Insere webhook sem tipo (deve usar default 'webhook')
  await comConta(contaId, async () => {
    const { linha } = await import('../src/db.js');
    const w = await linha(
      `INSERT INTO webhooks (url, eventos, segredo_cifrado, conta_id, criado_por)
       VALUES ('https://ex.test/w', ARRAY['teste'], 'v2:a:b:c', $1, 1) RETURNING tipo`,
      [contaId],
    );
    assert.equal(w.tipo, 'webhook', 'tipo padrão deve ser webhook');
  });

  // Tenta inserir tipo inválido (deve falhar com erro do CHECK)
  let errou = false;
  try {
    await comConta(contaId, async () => {
      const { query } = await import('../src/db.js');
      await query(
        `INSERT INTO webhooks (url, eventos, segredo_cifrado, conta_id, criado_por, tipo)
         VALUES ('https://ex2.test/w', ARRAY['teste'], 'v2:a:b:c', $1, 1, 'sms')`,
        [contaId],
      );
    });
  } catch { errou = true; }
  assert.equal(errou, true, 'deve recusar tipo desconhecido');
});
