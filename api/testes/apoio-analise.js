// Apoio aos testes de integração de analisarProcesso(): PostgreSQL em memória (PGlite) com as migrações e RLS, sem
// servidor HTTP. Só dados fictícios. Não é um arquivo de teste (o npm test só pega *.test.js).
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PGlite } from '@electric-sql/pglite';
import { PGLiteSocketServer } from '@electric-sql/pglite-socket';

const AQUI = path.dirname(fileURLToPath(import.meta.url));

export async function abrirBancoDeTeste() {
  const pglite = new PGlite();
  await pglite.exec('CREATE ROLE rito_app NOLOGIN');
  const socket = new PGLiteSocketServer({ db: pglite, port: 0, host: '127.0.0.1' });
  await socket.start();
  const porta = socket.server?.address?.().port ?? Number(socket.getServerConn().split(':').pop());
  Object.assign(process.env, {
    DATABASE_URL: `postgres://postgres@127.0.0.1:${porta}/postgres?sslmode=disable`, DB_PAPEL: 'rito_app', PG_MAX_CONEXOES: '1', MONITOR: '0',
    DATAJUD_URL: 'http://127.0.0.1:9', DJEN_URL: 'http://127.0.0.1:9', IA_PROVEDOR: 'nenhum', WHATSAPP_PROVEDOR: 'simulador',
  });
  const db = await import('../src/db.js');
  const { migrar } = await import('../src/migrar.js');
  db.abrirBanco();
  await migrar(path.join(AQUI, '..', 'migracoes'));

  // como dono das tabelas (sem RLS): para preparar os dados do teste
  async function comoDono(sql, params) {
    await pglite.exec('RESET ROLE');
    try { return (await pglite.query(sql, params)).rows; } finally { await pglite.exec('SET ROLE rito_app'); }
  }
  const [conta] = await comoDono(`INSERT INTO contas (nome) VALUES ('Escritório Exemplo') RETURNING id`);

  let seq = 0;
  /** Processo fictício da conta de teste. Devolve o id. */
  async function criarProcesso({ tribunal = 'trf6', segmento = 4, graus = [], datajudAtualizadoEm = null, encontrado = true } = {}) {
    seq++;
    const numero = `${String(seq).padStart(7, '0')}-00.2026.4.06.0000`;
    const [p] = await comoDono(`INSERT INTO processos (conta_id, numero_cnj, numero_limpo, tribunal, segmento, classe, monitorar, graus, datajud_atualizado_em, encontrado)
      VALUES ($1, $2, $3, $4, $5, 'Procedimento Comum Cível', true, $6, $7, $8) RETURNING id`,
    [conta.id, numero, numero.replace(/\D/g, ''), tribunal, segmento, JSON.stringify(graus), datajudAtualizadoEm, encontrado]);
    return p.id;
  }
  /** Movimentação fictícia (DataJud) do processo. */
  async function criarMovimentacao(processoId, dataHora, nome = 'Juntada de Petição') {
    await comoDono(`INSERT INTO movimentacoes (conta_id, processo_id, data_hora, codigo, nome, impressao) VALUES ($1, $2, $3, 85, $4, $5)`,
      [conta.id, processoId, dataHora, nome, `teste-${++seq}`]);
  }
  /** Intimação fictícia (DJEN) do processo. */
  async function criarIntimacao(processoId, texto, dia = '2026-11-27') {
    seq++;
    await comoDono(`INSERT INTO intimacoes (conta_id, djen_id, processo_id, numero_cnj, numero_limpo, sigla_tribunal, tipo_comunicacao, data_disponibilizacao, texto)
      SELECT $1, $2, p.id, p.numero_cnj, p.numero_limpo, 'TRF6', 'Intimação', $4, $3 FROM processos p WHERE p.id = $5`,
    [conta.id, 900000 + seq, texto, dia, processoId]);
  }
  /** analisarProcesso() como rotina do servidor (vê tudo do escritório), com o dia de hoje fixo. */
  async function analisar(processoId, hoje) {
    const { analisarProcesso } = await import('../src/analise.js');
    return db.comConta(conta.id, () => analisarProcesso(processoId, { hoje }));
  }
  async function fechar() {
    await db.fecharBanco().catch(() => {});
    await socket.stop().catch(() => {});
    await pglite.close().catch(() => {});
  }
  return { comoDono, criarProcesso, criarMovimentacao, criarIntimacao, analisar, fechar, conta: conta.id };
}
