// Testes do aviso por Telegram: migração 058, módulo telegram.js, rotas de configuração e entrega agrupada.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PGlite } from '@electric-sql/pglite';
import { PGLiteSocketServer } from '@electric-sql/pglite-socket';
import http from 'node:http';

const AQUI = path.dirname(fileURLToPath(import.meta.url));
let pglite, socket, servidor, base, fecharBanco;
let servidorFakeTelegram, respostaFake = 200;
export const recebidosFake = []; // exportado para limpeza nos testes

// Contas compartilhadas entre os testes (criadas no before para economizar o limite de 5 cadastros/min)
let cookieDono, cookieAdv, cookieClean, contaIdDono;

async function req(metodo, caminho, { corpo, cookie } = {}) {
  const ehEscrita = !['GET', 'HEAD'].includes(metodo);
  const res = await fetch(`${base}${caminho}`, {
    method: metodo,
    headers: {
      // servidor exige Content-Type: application/json em toda escrita (proteção CSRF)
      ...(ehEscrita ? { 'Content-Type': 'application/json' } : {}),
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

  // Servidor Telegram falso
  servidorFakeTelegram = http.createServer((fakeReq, fakeRes) => {
    let body = '';
    fakeReq.on('data', (d) => { body += d; });
    fakeReq.on('end', () => {
      recebidosFake.push({ url: fakeReq.url, body });
      fakeRes.writeHead(respostaFake, { 'Content-Type': 'application/json' });
      fakeRes.end(respostaFake >= 200 && respostaFake < 300
        ? '{"ok":true}'
        : '{"ok":false,"error_code":401,"description":"Unauthorized"}');
    });
  });
  await new Promise((ok) => servidorFakeTelegram.listen(0, '127.0.0.1', ok));
  const portaFake = servidorFakeTelegram.address().port;

  Object.assign(process.env, {
    CADASTRO_ABERTO: '1',
    DATABASE_URL: `postgres://postgres@127.0.0.1:${porta}/postgres?sslmode=disable`,
    DB_PAPEL: 'rito_app',
    PG_MAX_CONEXOES: '1',
    MONITOR: '0',
    WHATSAPP_PROVEDOR: 'simulador',
    IA_PROVEDOR: 'nenhum',
    RITO_CHAVE_SEGREDOS: 'chave-mestra-de-teste-com-mais-de-32-caracteres-seguros',
    TELEGRAM_API_BASE: `http://127.0.0.1:${portaFake}`,
    WEBHOOK_PERMITIR_LOCAL: '1',
    WEBHOOK_PERMITIR_HTTP: '1',
    RITO_URL_PUBLICA: 'https://painel.test',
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

  // Cria as contas compartilhadas (economiza o limite de 5 cadastros/sessão)
  const cadDono = await req('POST', '/api/auth/cadastro', {
    corpo: { escritorio: 'Escritório Principal', nome: 'Dono Principal', email: 'dono@tg.test', senha: 'SenhaForte123' },
  });
  assert.equal(cadDono.status, 201, `cadastro dono falhou: ${JSON.stringify(cadDono.dados)}`);
  cookieDono = cadDono.cookie;
  contaIdDono = cadDono.dados.conta.id;

  // Advogado (não-dono) — cria via /api/equipe, não via /api/auth/cadastro
  const advRes = await req('POST', '/api/equipe', {
    cookie: cookieDono,
    corpo: { nome: 'Adv Teste', email: 'adv@tg.test', papel: 'advogado' },
  });
  const loginAdv = await req('POST', '/api/auth/entrar', {
    corpo: { email: 'adv@tg.test', senha: advRes.dados.senha_provisoria },
  });
  cookieAdv = loginAdv.cookie;

  // Conta limpa para testes que precisam de um escritório sem webhooks
  const cadClean = await req('POST', '/api/auth/cadastro', {
    corpo: { escritorio: 'Escritório Limpo', nome: 'Dono Limpo', email: 'clean@tg.test', senha: 'SenhaForte123' },
  });
  assert.equal(cadClean.status, 201, `cadastro clean falhou: ${JSON.stringify(cadClean.dados)}`);
  cookieClean = cadClean.cookie;
});

after(async () => {
  if (servidor) await new Promise((ok) => servidor.close(ok));
  if (fecharBanco) await fecharBanco();
  if (socket) await socket.stop();
  if (pglite) await pglite.close();
  if (servidorFakeTelegram) await new Promise((ok) => servidorFakeTelegram.close(ok));
});

const TOKEN_FAKE = '123456789:AAHdqTcvCH1vGWJxfSeofSAs0K5PALDsaw35';
const CHAT_FAKE = '-1001234567890';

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

test('mensagemTelegram: lead.novo traz só a contagem, sem dados do contato', async () => {
  const { mensagemTelegram } = await import('../src/telegram.js');
  const um = mensagemTelegram('lead.novo', [{ lead_id: 7, origem: 'site' }], 'https://p.test');
  assert.equal(um, 'Rito: 1 contato novo pelo site. Abra o painel: https://p.test');
  const dois = mensagemTelegram('lead.novo', [{ lead_id: 7 }, { lead_id: 8 }], null);
  assert.equal(dois, 'Rito: 2 contatos novos pelo site.');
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
  const url = urlEnvio('123:ABC');
  assert.ok(url.includes('/bot123:ABC/sendMessage'));
});

// ---------------------------------------------------------------- Task 1: migração 058
test('migração 058: tipo padrão webhook e CHECK recusa valor desconhecido', async () => {
  const { comConta, linha, query } = await import('../src/db.js');

  // Insere webhook sem tipo (deve usar default 'webhook')
  await comConta(contaIdDono, async () => {
    const w = await linha(
      `INSERT INTO webhooks (url, eventos, segredo_cifrado, conta_id, criado_por)
       VALUES ('https://ex.test/w', ARRAY['teste'], 'v2:a:b:c', $1, 1) RETURNING tipo`,
      [contaIdDono],
    );
    assert.equal(w.tipo, 'webhook', 'tipo padrão deve ser webhook');
  });

  // Tenta inserir tipo inválido (deve falhar com erro do CHECK)
  let errou = false;
  try {
    await comConta(contaIdDono, async () => {
      await query(
        `INSERT INTO webhooks (url, eventos, segredo_cifrado, conta_id, criado_por, tipo)
         VALUES ('https://ex2.test/w', ARRAY['teste'], 'v2:a:b:c', $1, 1, 'sms')`,
        [contaIdDono],
      );
    });
  } catch { errou = true; }
  assert.equal(errou, true, 'deve recusar tipo desconhecido');

  // Limpa o webhook inserido diretamente para não afetar outros testes
  await comConta(contaIdDono, async () => {
    await query(`DELETE FROM webhooks WHERE url = 'https://ex.test/w'`);
  });
});

// ---------------------------------------------------------------- Task 3: rotas de configuração do canal Telegram
test('Task 3: advogado não pode criar canal Telegram (403)', async () => {
  const r = await req('POST', '/api/webhooks', {
    cookie: cookieAdv,
    corpo: { tipo: 'telegram', token: TOKEN_FAKE, chat_id: CHAT_FAKE, eventos: ['intimacao.nova'] },
  });
  assert.equal(r.status, 403);
});

test('Task 3: validação — token inválido, chat inválido e evento proibido retornam 400', async () => {
  // token inválido
  const r1 = await req('POST', '/api/webhooks', {
    cookie: cookieClean,
    corpo: { tipo: 'telegram', token: 'token-invalido', chat_id: CHAT_FAKE, eventos: ['intimacao.nova'] },
  });
  assert.equal(r1.status, 400, `esperado 400 token inválido, recebeu ${r1.status}`);

  // chat inválido
  const r2 = await req('POST', '/api/webhooks', {
    cookie: cookieClean,
    corpo: { tipo: 'telegram', token: TOKEN_FAKE, chat_id: 'chat-invalido', eventos: ['intimacao.nova'] },
  });
  assert.equal(r2.status, 400, `esperado 400 chat inválido, recebeu ${r2.status}`);

  // evento não permitido para Telegram
  const r3 = await req('POST', '/api/webhooks', {
    cookie: cookieClean,
    corpo: { tipo: 'telegram', token: TOKEN_FAKE, chat_id: CHAT_FAKE, eventos: ['cliente.novo_processo'] },
  });
  assert.equal(r3.status, 400, `esperado 400 evento proibido, recebeu ${r3.status}`);

  // Nenhum canal deve ter sido gravado
  const lista = await req('GET', '/api/webhooks', { cookie: cookieClean });
  const canaisTelegram = lista.dados.webhooks.filter((w) => w.tipo === 'telegram');
  assert.equal(canaisTelegram.length, 0, 'nenhum canal telegram deve ter sido criado');
});

test('Task 3: dono cria canal Telegram, resposta sem token, GET lista com tipo e destino', async () => {
  const criado = await req('POST', '/api/webhooks', {
    cookie: cookieDono,
    corpo: { tipo: 'telegram', token: TOKEN_FAKE, chat_id: CHAT_FAKE, eventos: ['intimacao.nova'] },
  });
  assert.equal(criado.status, 201, JSON.stringify(criado.dados));
  assert.ok(!JSON.stringify(criado.dados).includes(TOKEN_FAKE), 'resposta não deve conter token');
  const whId = criado.dados.webhook.id;

  // GET lista o canal com tipo telegram e sem token
  const lista = await req('GET', '/api/webhooks', { cookie: cookieDono });
  const canal = lista.dados.webhooks.find((w) => w.id === whId);
  assert.ok(canal, 'canal deve aparecer na lista');
  assert.equal(canal.tipo, 'telegram');
  assert.equal(canal.destino, CHAT_FAKE);
  assert.ok(!JSON.stringify(canal).includes(TOKEN_FAKE), 'lista não deve conter token');

  // Limpa para não afetar próximos testes
  await req('DELETE', `/api/webhooks/${whId}`, { cookie: cookieDono });
});

test('Task 3: botão testar envia mensagem ao servidor Telegram falso e entrega fica entregue', async () => {
  recebidosFake.length = 0;
  respostaFake = 200;

  const criado = await req('POST', '/api/webhooks', {
    cookie: cookieDono,
    corpo: { tipo: 'telegram', token: TOKEN_FAKE, chat_id: CHAT_FAKE, eventos: ['intimacao.nova'] },
  });
  assert.equal(criado.status, 201);
  const whId = criado.dados.webhook.id;

  const testeR = await req('POST', `/api/webhooks/${whId}/testar`, { cookie: cookieDono, corpo: {} });
  assert.equal(testeR.status, 200, JSON.stringify(testeR.dados));
  assert.equal(testeR.dados.entrega.situacao, 'entregue', JSON.stringify(testeR.dados));

  // Servidor fake recebeu POST com o chat_id correto
  assert.equal(recebidosFake.length, 1, 'deve ter recebido exatamente 1 requisição');
  const corpo = JSON.parse(recebidosFake[0].body);
  assert.equal(corpo.chat_id, CHAT_FAKE);
  assert.ok(typeof corpo.text === 'string' && corpo.text.length > 0);

  await req('DELETE', `/api/webhooks/${whId}`, { cookie: cookieDono });
});

test('Task 3: servidor Telegram respondendo 401 — entrega fica pendente/erro e coluna erro não contém token', async () => {
  recebidosFake.length = 0;
  respostaFake = 401;

  const criado = await req('POST', '/api/webhooks', {
    cookie: cookieDono,
    corpo: { tipo: 'telegram', token: TOKEN_FAKE, chat_id: CHAT_FAKE, eventos: ['intimacao.nova'] },
  });
  const whId = criado.dados.webhook.id;

  const testeR = await req('POST', `/api/webhooks/${whId}/testar`, { cookie: cookieDono, corpo: {} });
  assert.ok(['pendente', 'erro'].includes(testeR.dados.entrega.situacao), 'deve ficar pendente ou erro');
  if (testeR.dados.entrega.erro) {
    assert.ok(!testeR.dados.entrega.erro.includes(TOKEN_FAKE), 'erro não deve conter token');
  }

  respostaFake = 200;
  await req('DELETE', `/api/webhooks/${whId}`, { cookie: cookieDono });
});

test('Task 3: segredo no banco fica cifrado e é recuperável via decifrar', async () => {
  const { comConta, linha: linhaDb } = await import('../src/db.js');
  const { decifrar, CONTEXTO } = await import('../src/segredos.js');

  const criado = await req('POST', '/api/webhooks', {
    cookie: cookieDono,
    corpo: { tipo: 'telegram', token: TOKEN_FAKE, chat_id: CHAT_FAKE, eventos: ['intimacao.nova'] },
  });
  assert.equal(criado.status, 201, JSON.stringify(criado.dados));
  const whId = criado.dados.webhook.id;
  assert.ok(Number.isInteger(whId), `webhook.id deve ser inteiro, foi: ${whId}`);

  const row = await comConta(contaIdDono, () =>
    linhaDb('SELECT segredo_cifrado FROM webhooks WHERE id = $1', [whId]),
  );
  assert.ok(row, 'linha deve existir no banco');
  const cifrado = row.segredo_cifrado;
  assert.ok(!cifrado.includes(TOKEN_FAKE), 'banco não deve conter token em texto claro');
  const tokenRecuperado = decifrar(cifrado, CONTEXTO.telegram(contaIdDono));
  assert.equal(tokenRecuperado, TOKEN_FAKE, 'deve recuperar o token ao decifrar');

  await req('DELETE', `/api/webhooks/${whId}`, { cookie: cookieDono });
});

// ---------------------------------------------------------------- Task 4: entrega agrupada na rodada
test('Task 4: 30 entregas processo.movimentacao_nova viram 1 mensagem com contagem 30', async () => {
  recebidosFake.length = 0;
  respostaFake = 200;
  const { comConta, query: q, linhas: ls } = await import('../src/db.js');
  const { rodadaWebhooks } = await import('../src/webhooks.js');

  const criado = await req('POST', '/api/webhooks', {
    cookie: cookieDono,
    corpo: { tipo: 'telegram', token: TOKEN_FAKE, chat_id: CHAT_FAKE, eventos: ['processo.movimentacao_nova'] },
  });
  assert.equal(criado.status, 201, JSON.stringify(criado.dados));
  const whId = criado.dados.webhook.id;

  await comConta(contaIdDono, async () => {
    for (let i = 0; i < 30; i++) {
      await q(`INSERT INTO webhook_entregas (webhook_id, evento, dados, proxima_tentativa)
        VALUES ($1, 'processo.movimentacao_nova', $2, now() - interval '1 second')`,
        [whId, JSON.stringify({ novas: 1 })]);
    }
  });

  await rodadaWebhooks();

  assert.equal(recebidosFake.length, 1, `deve enviar 1 mensagem, enviou ${recebidosFake.length}`);
  const corpo = JSON.parse(recebidosFake[0].body);
  assert.equal(corpo.chat_id, CHAT_FAKE);
  assert.ok(corpo.text.includes('30'), `texto deve conter 30, foi: "${corpo.text}"`);
  assert.ok(corpo.text.includes('movimentaç'), `texto deve falar de movimentações, foi: "${corpo.text}"`);

  const entregas = await comConta(contaIdDono, () =>
    ls('SELECT situacao FROM webhook_entregas WHERE webhook_id = $1', [whId]));
  assert.ok(entregas.every((e) => e.situacao === 'entregue'), 'todas devem ficar entregue');

  await req('DELETE', `/api/webhooks/${whId}`, { cookie: cookieDono });
});

test('Task 4: intimacao.nova e movimentacao_nova do mesmo canal geram 2 mensagens distintas', async () => {
  recebidosFake.length = 0;
  respostaFake = 200;
  const { comConta, query: q } = await import('../src/db.js');
  const { rodadaWebhooks } = await import('../src/webhooks.js');

  const criado = await req('POST', '/api/webhooks', {
    cookie: cookieDono,
    corpo: { tipo: 'telegram', token: TOKEN_FAKE, chat_id: CHAT_FAKE, eventos: ['intimacao.nova', 'processo.movimentacao_nova'] },
  });
  const whId = criado.dados.webhook.id;

  await comConta(contaIdDono, async () => {
    await q(`INSERT INTO webhook_entregas (webhook_id, evento, dados, proxima_tentativa)
      VALUES ($1, 'intimacao.nova', $2, now() - interval '1 second')`,
      [whId, JSON.stringify({ intimacoes: [{}] })]);
    await q(`INSERT INTO webhook_entregas (webhook_id, evento, dados, proxima_tentativa)
      VALUES ($1, 'processo.movimentacao_nova', $2, now() - interval '1 second')`,
      [whId, JSON.stringify({ novas: 2 })]);
  });

  await rodadaWebhooks();
  assert.equal(recebidosFake.length, 2, `deve enviar 2 mensagens, enviou ${recebidosFake.length}`);

  await req('DELETE', `/api/webhooks/${whId}`, { cookie: cookieDono });
});

test('Task 4: servidor Telegram 500 — entregas ficam pendente/erro com tentativas=1', async () => {
  recebidosFake.length = 0;
  respostaFake = 500;
  const { comConta, query: q, linhas: ls } = await import('../src/db.js');
  const { rodadaWebhooks } = await import('../src/webhooks.js');

  const criado = await req('POST', '/api/webhooks', {
    cookie: cookieDono,
    corpo: { tipo: 'telegram', token: TOKEN_FAKE, chat_id: CHAT_FAKE, eventos: ['intimacao.nova'] },
  });
  const whId = criado.dados.webhook.id;

  await comConta(contaIdDono, () =>
    q(`INSERT INTO webhook_entregas (webhook_id, evento, dados, proxima_tentativa)
      VALUES ($1, 'intimacao.nova', $2, now() - interval '1 second')`,
      [whId, JSON.stringify({ intimacoes: [{}] })]));

  await rodadaWebhooks();

  const entregas = await comConta(contaIdDono, () =>
    ls(`SELECT situacao, tentativas FROM webhook_entregas WHERE webhook_id = $1`, [whId]));
  assert.ok(entregas.length > 0, 'deve ter entrega');
  assert.ok(['pendente', 'erro'].includes(entregas[0].situacao), 'deve ficar pendente ou erro');
  assert.ok(entregas[0].tentativas >= 1, 'tentativas deve ser >= 1');

  respostaFake = 200;
  await req('DELETE', `/api/webhooks/${whId}`, { cookie: cookieDono });
});

test('Task 4: corpo da mensagem não contém numero_cnj mesmo que dados o tragam', async () => {
  recebidosFake.length = 0;
  respostaFake = 200;
  const { comConta, query: q } = await import('../src/db.js');
  const { rodadaWebhooks } = await import('../src/webhooks.js');

  const criado = await req('POST', '/api/webhooks', {
    cookie: cookieDono,
    corpo: { tipo: 'telegram', token: TOKEN_FAKE, chat_id: CHAT_FAKE, eventos: ['processo.movimentacao_nova'] },
  });
  const whId = criado.dados.webhook.id;

  await comConta(contaIdDono, () =>
    q(`INSERT INTO webhook_entregas (webhook_id, evento, dados, proxima_tentativa)
      VALUES ($1, 'processo.movimentacao_nova', $2, now() - interval '1 second')`,
      [whId, JSON.stringify({ novas: 1, numero_cnj: '0001234-56.2023.8.26.0001', cliente: 'João Secreto' })]));

  await rodadaWebhooks();

  assert.equal(recebidosFake.length, 1, 'deve ter enviado 1 mensagem');
  const corpoMsg = JSON.parse(recebidosFake[0].body);
  assert.ok(!corpoMsg.text.includes('0001234'), 'não deve expor número CNJ');
  assert.ok(!corpoMsg.text.includes('João'), 'não deve expor nome de cliente');

  await req('DELETE', `/api/webhooks/${whId}`, { cookie: cookieDono });
});

// ---------------------------------------------------------------- Achado 1: dados NULL não derruba a rodada
test('dados NULL na entrega Telegram não lança erro e a entrega é processada', async () => {
  recebidosFake.length = 0;
  respostaFake = 200;
  const { comConta, query: q, linhas: ls } = await import('../src/db.js');
  const { rodadaWebhooks } = await import('../src/webhooks.js');

  const criado = await req('POST', '/api/webhooks', {
    cookie: cookieDono,
    corpo: { tipo: 'telegram', token: TOKEN_FAKE, chat_id: CHAT_FAKE, eventos: ['intimacao.nova'] },
  });
  assert.equal(criado.status, 201, JSON.stringify(criado.dados));
  const whId = criado.dados.webhook.id;

  // Insere entrega com dados JSON null (typeof null === 'object' causava crash antes da correção).
  // A coluna é NOT NULL (SQL), mas aceita JSON null ('null'::jsonb) — pg devolve null JS.
  await comConta(contaIdDono, () =>
    q(`INSERT INTO webhook_entregas (webhook_id, evento, dados, proxima_tentativa)
       VALUES ($1, 'intimacao.nova', $2, now() - interval '1 second')`, [whId, JSON.stringify(null)]));

  await assert.doesNotReject(() => rodadaWebhooks(), 'rodada não deve lançar com dados NULL');

  const entregas = await comConta(contaIdDono, () =>
    ls('SELECT situacao FROM webhook_entregas WHERE webhook_id = $1', [whId]));
  assert.ok(entregas.length > 0, 'deve ter entrega');
  assert.ok(['entregue', 'pendente', 'erro'].includes(entregas[0].situacao), 'entrega deve ter situação válida');

  await req('DELETE', `/api/webhooks/${whId}`, { cookie: cookieDono });
});

// ---------------------------------------------------------------- Achado 2: unicidade do canal Telegram por escritório
test('segundo canal Telegram no mesmo escritório é rejeitado com 409', async () => {
  const criado1 = await req('POST', '/api/webhooks', {
    cookie: cookieClean,
    corpo: { tipo: 'telegram', token: TOKEN_FAKE, chat_id: CHAT_FAKE, eventos: ['intimacao.nova'] },
  });
  assert.equal(criado1.status, 201, `primeiro canal deve ser criado: ${JSON.stringify(criado1.dados)}`);

  const criado2 = await req('POST', '/api/webhooks', {
    cookie: cookieClean,
    corpo: { tipo: 'telegram', token: TOKEN_FAKE, chat_id: '-9999999999', eventos: ['intimacao.nova'] },
  });
  assert.equal(criado2.status, 409, `segundo canal deve retornar 409, recebeu ${criado2.status}`);
  assert.ok(criado2.dados?.erro?.includes('Já existe'), `mensagem deve indicar canal existente: ${JSON.stringify(criado2.dados)}`);

  await req('DELETE', `/api/webhooks/${criado1.dados.webhook.id}`, { cookie: cookieClean });
});

test('dois canais Telegram criados ao mesmo tempo: só um passa (índice único)', async () => {
  const corpo = (chat) => ({ cookie: cookieClean, corpo: { tipo: 'telegram', token: TOKEN_FAKE, chat_id: chat, eventos: ['intimacao.nova'] } });
  const [a, b] = await Promise.all([req('POST', '/api/webhooks', corpo(CHAT_FAKE)), req('POST', '/api/webhooks', corpo('-8888888888'))]);
  const status = [a.status, b.status].sort();
  assert.deepEqual(status, [201, 409], `esperava um 201 e um 409, veio ${status}`);
  const criado = a.status === 201 ? a : b;
  await req('DELETE', `/api/webhooks/${criado.dados.webhook.id}`, { cookie: cookieClean });
});
