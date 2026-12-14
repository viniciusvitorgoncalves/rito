// Sistema do processo pelo mapa do próprio Rito (tribunais_sistemas), nunca pelo campo "sistema" do DataJud (que
// diz "Projudi" para processos do eproc do TRF6). Só dados fictícios.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { abrirBancoDeTeste } from './apoio-analise.js';

let banco, sistemaDoProcesso, NOME_SISTEMA, comConta;
before(async () => {
  banco = await abrirBancoDeTeste();
  ({ sistemaDoProcesso, NOME_SISTEMA } = await import('../src/sistema-processo.js'));
  ({ comConta } = await import('../src/db.js'));
  // tribunal fictício com a lista de sistemas vazia
  await banco.comoDono(`INSERT INTO tribunais_sistemas (sigla, nome, segmento, sistemas) VALUES ('tx-vazio', 'Tribunal Exemplo Vazio', 'estadual', '{}')`);
});
after(() => banco?.fechar());

const sistema = (t) => comConta(banco.conta, () => sistemaDoProcesso(t));

test('nomes dos sistemas', () => {
  assert.deepEqual(NOME_SISTEMA, { pje: 'PJe', eproc: 'eproc', esaj: 'e-SAJ', projudi: 'Projudi', outro: 'sistema próprio' });
});

test('TRF6 devolve eproc com a url oficial', async () => {
  for (const t of ['trf6', 'TRF6']) {
    assert.deepEqual(await sistema(t), {
      codigo: 'eproc', nome: 'eproc', url_consulta: 'https://portal.trf6.jus.br/consulta-eproc/', observacao: 'PJe legado só para consulta.',
    });
  }
});

test('outros tribunais ficam sem url de consulta', async () => {
  const r = await sistema('trf2');
  assert.equal(r.codigo, 'eproc');
  assert.equal(r.url_consulta, null);
  const n = await banco.comoDono('SELECT count(*)::int AS n FROM tribunais_sistemas WHERE url_consulta IS NOT NULL');
  assert.equal(n[0].n, 1);
});

test('tribunal ausente da tabela devolve null', async () => {
  assert.equal(await sistema('tribunal-exemplo'), null);
  assert.equal(await sistema(null), null);
  assert.equal(await sistema(''), null);
});

test('sistemas vazio devolve null', async () => {
  assert.equal(await sistema('tx-vazio'), null);
});

test('a migração recusa url_consulta em http', async () => {
  await assert.rejects(banco.comoDono(`UPDATE tribunais_sistemas SET url_consulta = 'http://portal.trf6.jus.br/consulta-eproc/' WHERE sigla = 'trf6'`), /check/i);
});

test('recusa domínio fora de .jus.br', async () => {
  for (const url of ['https://exemplo.com/consulta', 'https://trf6.jus.br.exemplo.com/', 'https://exemplojus.br/']) {
    await assert.rejects(banco.comoDono(`UPDATE tribunais_sistemas SET url_consulta = $1 WHERE sigla = 'trf6'`, [url]), /check/i, url);
  }
});

test('analisarProcesso expõe processo.sistema', async () => {
  const id = await banco.criarProcesso({ tribunal: 'trf6', graus: [{ grau: 'G1', atualizado_em: '2026-12-10T12:00:00Z', sistema: 'Projudi' }] });
  const a = await banco.analisar(id, '2026-12-14');
  assert.equal(a.processo.sistema.codigo, 'eproc', 'nunca o "sistema" que vem do DataJud');
  assert.equal(a.processo.sistema.url_consulta, 'https://portal.trf6.jus.br/consulta-eproc/');
  const fora = await banco.analisar(await banco.criarProcesso({ tribunal: 'tribunal-exemplo' }), '2026-12-14');
  assert.equal(fora.processo.sistema, null);
});

test('TRF6 com DataJud defasado: o aviso manda conferir no eproc', async () => {
  const id = await banco.criarProcesso({ tribunal: 'trf6', graus: [{ grau: 'G1', atualizado_em: '2026-08-19T12:00:00Z', sistema: 'Projudi' }] });
  await banco.criarMovimentacao(id, '2025-11-10T12:00:00Z');
  const a = await banco.analisar(id, '2026-12-14');
  assert.ok(a.alertas.includes('O DataJud só tem dados deste processo até 19/08/2026 (há 117 dias). Andamentos posteriores não aparecem aqui: confira no eproc.'), JSON.stringify(a.alertas));
});
