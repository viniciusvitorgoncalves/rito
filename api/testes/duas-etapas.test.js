// Verificação em duas etapas (TOTP): ligar, entrar, códigos de uso único, recuperação, responsável e troca da chave.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PGlite } from '@electric-sql/pglite';
import { PGLiteSocketServer } from '@electric-sql/pglite-socket';

const AQUI = path.dirname(fileURLToPath(import.meta.url));
let pglite, socket, servidor, base, fecharBanco;

let duas, segredos, trocar;
async function cru(metodo, caminho, { corpo, headers = {}, cookie } = {}) {
  const res = await fetch(`${base}${caminho}`, { method: metodo, headers: { ...headers, ...(cookie ? { Cookie: cookie } : {}) }, body: corpo });
  const txt = await res.text();
  let json = null;
  try { json = JSON.parse(txt); } catch { /* não é JSON */ }
  return { status: res.status, corpo: json, texto: txt, headers: res.headers };
}

function sessao() {
  let cookie = null;
  const f = async (metodo, caminho, corpo) => {
    const res = await fetch(`${base}${caminho}`, {
      method: metodo,
      headers: { ...(corpo !== undefined ? { 'Content-Type': 'application/json' } : {}), ...(cookie ? { Cookie: cookie } : {}) },
      body: corpo !== undefined ? JSON.stringify(corpo) : undefined,
    });
    const sc = res.headers.get('set-cookie');
    if (sc) cookie = sc.split(';')[0];
    return { status: res.status, corpo: await res.json().catch(() => null), headers: res.headers };
  };
  f.cookie = () => cookie;
  return f;
}

before(async () => {
  pglite = new PGlite();
  await pglite.exec('CREATE ROLE rito_app NOLOGIN');
  socket = new PGLiteSocketServer({ db: pglite, port: 0, host: '127.0.0.1' });
  await socket.start();
  const porta = socket.server?.address?.().port ?? Number(socket.getServerConn().split(':').pop());
  Object.assign(process.env, {
    CADASTRO_ABERTO: '1', // os testes criam vários escritórios (sem a variável, só a primeira conta)
    DATABASE_URL: `postgres://postgres@127.0.0.1:${porta}/postgres?sslmode=disable`,
    DB_PAPEL: 'rito_app',
    PG_MAX_CONEXOES: '1',
    MONITOR: '0',
    WHATSAPP_PROVEDOR: 'simulador',
    IA_PROVEDOR: 'nenhum',
    RITO_CHAVE_SEGREDOS: 'chave-de-teste-do-ataque-0123456789',
  });
  delete process.env.DATAJUD_API_KEY;
  const db = await import('../src/db.js');
  fecharBanco = db.fecharBanco;
  db.abrirBanco();
  const { migrar } = await import('../src/migrar.js');
  await migrar(path.join(AQUI, '..', 'migracoes'));
  duas = await import('../src/duas-etapas.js');
  segredos = await import('../src/segredos.js');
  trocar = await import('../src/trocar-chave.js');
  const { criarServidor } = await import('../server.js');
  servidor = criarServidor();
  await new Promise((ok) => servidor.listen(0, '127.0.0.1', ok));
  base = `http://127.0.0.1:${servidor.address().port}`;
});


after(async () => {
  await new Promise((ok) => setTimeout(ok, 300));
  await new Promise((ok) => servidor?.close(ok));
  await fecharBanco?.();
  await socket?.stop();
  await pglite?.close();
});

const SENHA = 'senha12345';
// código que ainda não foi usado: o passo seguinte também vale (tolerância de 30 s)
const codigo = (segredo, mais = 0) => duas.codigoDoPasso(segredo, duas.passoAtual() + mais);

test('TOTP: vetores da RFC 6238', () => {
  const s = duas.base32(Buffer.from('12345678901234567890'));
  assert.equal(s, 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ');
  for (const [t, c] of [[59, '287082'], [1111111109, '081804'], [1234567890, '005924'], [20000000000, '353130']]) {
    assert.equal(duas.codigoDoPasso(s, Math.floor(t / 30)), c);
  }
});

test('duas etapas: ligar, entrar com código, recuperar e desligar', async () => {
  const D = sessao(), OUTRA = sessao();
  const entrar = (cod, senha = SENHA) => sessao()('POST', '/api/auth/entrar', { email: 'dona@duas.test', senha, ...(cod ? { codigo: cod } : {}) });
  assert.equal((await D('POST', '/api/auth/cadastro', { escritorio: 'Escritório Duas', nome: 'Dra. Dona Teste', email: 'dona@duas.test', senha: SENHA })).status, 201);
  assert.equal((await OUTRA('POST', '/api/auth/entrar', { email: 'dona@duas.test', senha: SENHA })).status, 200);

  assert.equal((await D('POST', '/api/eu/duas-etapas/preparar', { senha: 'errada123' })).status, 400);
  const p = await D('POST', '/api/eu/duas-etapas/preparar', { senha: SENHA });
  assert.equal(p.status, 200, JSON.stringify(p.corpo));
  const { segredo } = p.corpo;
  assert.match(segredo, /^[A-Z2-7]{32}$/);
  assert.equal((await entrar()).status, 200, 'só preparar não muda o login');
  assert.equal((await D('POST', '/api/eu/duas-etapas/ativar', { codigo: 'abc' })).status, 400);

  const a = await D('POST', '/api/eu/duas-etapas/ativar', { codigo: codigo(segredo, -1) });
  assert.equal(a.status, 200, JSON.stringify(a.corpo));
  const rec = a.corpo.codigos_recuperacao;
  assert.equal(new Set(rec).size, 8);
  assert.equal((await OUTRA('GET', '/api/eu')).status, 401, 'a sessão aberta só com senha cai');
  assert.equal((await D('GET', '/api/eu')).status, 200);
  assert.equal((await D('POST', '/api/eu/duas-etapas/preparar', { senha: SENHA })).status, 409, 'não troca o segredo com ela ligada');

  let r = await entrar();
  assert.equal(r.status, 401);
  assert.equal(r.corpo.precisa_codigo, true);
  assert.equal(r.headers.get('set-cookie'), null, 'sem código não há sessão');
  r = await entrar(null, 'errada123');
  assert.equal(r.corpo.precisa_codigo, undefined, 'senha errada não revela que há duas etapas');

  const c = codigo(segredo);
  const juntos = (await Promise.all([entrar(c), entrar(c)])).map((x) => x.status).sort();
  assert.deepEqual(juntos, [200, 401], 'o mesmo código só entra uma vez');
  assert.equal((await entrar(rec[0].toLowerCase())).status, 200, 'código de recuperação entra');
  assert.equal((await entrar(rec[0])).status, 401, 'e só uma vez');
  assert.equal((await D('GET', '/api/eu/duas-etapas')).corpo.codigos_restantes, 7);

  assert.equal((await D('POST', '/api/eu/duas-etapas/desativar', { senha: SENHA })).status, 400, 'desligar pede o código');
  assert.equal((await D('POST', '/api/eu/duas-etapas/desativar', { senha: SENHA, codigo: rec[1] })).status, 200);
  assert.equal((await entrar()).status, 200);
});

test('duas etapas: responsável desliga a de quem perdeu o celular; token não mexe; troca da chave mestra', async () => {
  const D = sessao(), P = sessao(), OUTRO = sessao();
  await D('POST', '/api/auth/cadastro', { escritorio: 'Escritório Três', nome: 'Dr. Dono Teste', email: 'dono@tres.test', senha: SENHA });
  await OUTRO('POST', '/api/auth/cadastro', { escritorio: 'Escritório Quatro', nome: 'Dr. Outro Teste', email: 'outro@quatro.test', senha: SENHA });
  const novo = (await D('POST', '/api/equipe', { nome: 'Pessoa Teste', email: 'pessoa@tres.test', papel: 'advogado' })).corpo;
  const senha = novo.senha_provisoria;
  const entrar = (cod) => sessao()('POST', '/api/auth/entrar', { email: 'pessoa@tres.test', senha, codigo: cod });
  await P('POST', '/api/auth/entrar', { email: 'pessoa@tres.test', senha });
  const { segredo } = (await P('POST', '/api/eu/duas-etapas/preparar', { senha })).corpo;
  assert.equal((await P('POST', '/api/eu/duas-etapas/ativar', { codigo: codigo(segredo, -1) })).status, 200);

  const token = (await P('POST', '/api/tokens', { nome: 'Teste', escopo: 'escrita', dias: 7 })).corpo.token;
  assert.equal((await cru('GET', '/api/eu/duas-etapas', { headers: { Authorization: `Bearer ${token}` } })).status, 403);

  const rota = `/api/equipe/${novo.usuario.id}/duas-etapas`;
  const naLista = async (s) => (await s('GET', '/api/equipe')).corpo.equipe.find((m) => m.id === novo.usuario.id).duas_etapas;
  assert.equal(await naLista(D), true);
  assert.equal(await naLista(P), undefined, 'só o responsável vê quem usa');
  assert.equal((await P('DELETE', rota, {})).status, 403);
  assert.equal((await OUTRO('DELETE', rota, {})).status, 404);

  // troca da chave mestra: o segredo da pessoa e o token do Telegram são regravados
  const tg = await D('POST', '/api/webhooks', { tipo: 'telegram', token: `123456789:${'A'.repeat(35)}`, chat_id: '-1001234567890', eventos: ['intimacao.nova'] });
  assert.equal(tg.status, 201, JSON.stringify(tg.corpo));
  const velha = process.env.RITO_CHAVE_SEGREDOS;
  process.env.RITO_CHAVE_SEGREDOS_ANTIGA = velha;
  process.env.RITO_CHAVE_SEGREDOS = 'outra-chave-de-teste-0123456789';
  const res = await trocar.trocarChaveSegredos({ aplicar: true });
  delete process.env.RITO_CHAVE_SEGREDOS_ANTIGA;
  assert.deepEqual(res.ilegiveis, []);
  assert.equal(res.regravados, 2);
  assert.equal((await entrar(codigo(segredo))).status, 200, 'o código continua valendo com a chave nova');

  assert.equal((await D('DELETE', rota, {})).status, 200);
  assert.equal((await P('GET', '/api/eu')).status, 401, 'as sessões caem');
  assert.equal((await entrar()).status, 200, 'volta a entrar só com a senha');
});
