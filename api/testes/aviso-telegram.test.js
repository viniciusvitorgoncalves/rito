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

// ---------------------------------------------------------------- Task 2: telegram.js (unitários, sem banco)
test('tokenValido: aceita token real e recusa formato inválido', async () => {
  const { tokenValido } = await import('../src/telegram.js');
  assert.equal(tokenValido('123456789:AAHdqTcvCH1vGWJxfSeofSAs0K5PALDsaw35'), true);
  assert.equal(tokenValido('12345:ABC'), false, 'token curto demais');
  assert.equal(tokenValido('abc:AAHdqTcvCH1vGWJxfSeofSAs0K5PALDsaw35'), false, 'id não numérico');
  assert.equal(tokenValido(''), false);
});

test('chatValido: aceita chat_id numérico e recusa texto', async () => {
  const { chatValido } = await import('../src/telegram.js');
  assert.equal(chatValido('-1001234567890'), true);
  assert.equal(chatValido('123456789'), true);
  assert.equal(chatValido('abc'), false);
  assert.equal(chatValido(''), false);
});

test('mensagemTelegram: intimacao.nova com contagem e link', async () => {
  const { mensagemTelegram } = await import('../src/telegram.js');
  const msg2 = mensagemTelegram('intimacao.nova', [{ intimacoes: [{}, {}] }], 'https://p.test');
  assert.equal(msg2, 'Rito: 2 intimações novas. Abra o painel: https://p.test');
  const msg1 = mensagemTelegram('intimacao.nova', [{ intimacoes: [{}] }], 'https://p.test');
  assert.equal(msg1, 'Rito: 1 intimação nova. Abra o painel: https://p.test');
});

test('mensagemTelegram: processo.movimentacao_nova soma itens', async () => {
  const { mensagemTelegram } = await import('../src/telegram.js');
  const msg = mensagemTelegram('processo.movimentacao_nova', [{ novas: 2 }, { novas: 3 }], 'https://p.test');
  assert.equal(msg, 'Rito: 5 movimentações novas em processos acompanhados. Abra o painel: https://p.test');
});

test('mensagemTelegram: evento teste', async () => {
  const { mensagemTelegram } = await import('../src/telegram.js');
  const msg = mensagemTelegram('teste', [], 'https://p.test');
  assert.equal(msg, 'Rito: teste do aviso por Telegram. Se você recebeu esta mensagem, está funcionando.');
});

test('mensagemTelegram: sem urlPublica omite "Abra o painel"', async () => {
  const { mensagemTelegram } = await import('../src/telegram.js');
  const msg = mensagemTelegram('intimacao.nova', [{ intimacoes: [{}] }]);
  assert.ok(!msg.includes('Abra o painel'), 'não deve ter link se urlPublica ausente');
});

test('mensagemTelegram: nunca expõe dados de processo mesmo que dados os tragam', async () => {
  const { mensagemTelegram } = await import('../src/telegram.js');
  const msg = mensagemTelegram('processo.movimentacao_nova',
    [{ novas: 1, numero_cnj: '0001234-56.2023.8.26.0001', cliente: 'João', publicacao: 'texto sensível' }],
    'https://p.test');
  assert.ok(!msg.includes('0001234'), 'não pode expor número CNJ');
  assert.ok(!msg.includes('João'), 'não pode expor nome de cliente');
  assert.ok(!msg.includes('texto sensível'), 'não pode expor texto de publicação');
});

test('limparErro: troca o token por ***', async () => {
  const { limparErro } = await import('../src/telegram.js');
  const token = '123:AAA';
  const result = limparErro(`falhou bot${token}/sendMessage`, token);
  assert.ok(!result.includes(token), 'não deve conter o token');
  assert.ok(result.includes('***'), 'deve conter ***');
  assert.equal(limparErro(null, token), null);
});

test('corpoEnvio e urlEnvio: formato correto', async () => {
  const { corpoEnvio, urlEnvio } = await import('../src/telegram.js');
  const corpo = JSON.parse(corpoEnvio('-100123', 'olá'));
  assert.equal(corpo.chat_id, '-100123');
  assert.equal(corpo.text, 'olá');
  assert.equal(corpo.disable_web_page_preview, true);
  // urlEnvio sem WEBHOOK_PERMITIR_LOCAL usa a URL padrão do Telegram
  delete process.env.TELEGRAM_API_BASE;
  const url = urlEnvio('123:ABC');
  assert.ok(url.includes('api.telegram.org'), 'deve usar domínio padrão');
  assert.ok(url.includes('/bot123:ABC/sendMessage'));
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
