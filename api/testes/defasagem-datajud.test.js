// Defasagem do DataJud: quando o dado do tribunal está velho, o painel não pode dizer "Sem movimentação há N dias"
// (o processo pode estar andando no sistema do tribunal). Só dados fictícios; "hoje" fixo.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { avaliarDefasagem, DATAJUD_DEFASADO_DIAS } from '../src/defasagem.js';
import { abrirBancoDeTeste } from './apoio-analise.js';

const HOJE = '2026-12-14';

test('limiar é 30 dias', () => assert.equal(DATAJUD_DEFASADO_DIAS, 30));

test('referencia vem do grau mais recente', () => {
  const r = avaliarDefasagem({
    graus: [{ atualizado_em: '2026-08-19T12:00:00.000Z' }, { atualizado_em: '2026-10-13T12:00:00.000Z' }, { atualizado_em: '2026-09-01T12:00:00.000Z' }],
    datajudAtualizadoEm: '2026-01-01T12:00:00.000Z', hoje: HOJE,
  });
  assert.deepEqual(r, { referencia: '2026-10-13', dias: 62, defasado: true });
});

test('sem graus usa datajudAtualizadoEm', () => {
  assert.deepEqual(avaliarDefasagem({ graus: [], datajudAtualizadoEm: new Date('2026-12-04T12:00:00Z'), hoje: HOJE }),
    { referencia: '2026-12-04', dias: 10, defasado: false });
  assert.equal(avaliarDefasagem({ graus: null, datajudAtualizadoEm: '2026-08-19T12:00:00Z', hoje: HOJE }).referencia, '2026-08-19');
});

test('sem nenhuma data não é defasado e dias é null', () => {
  assert.deepEqual(avaliarDefasagem({ graus: [{ atualizado_em: null }], datajudAtualizadoEm: null, hoje: HOJE }),
    { referencia: null, dias: null, defasado: false });
  assert.deepEqual(avaliarDefasagem({ graus: null, datajudAtualizadoEm: null, hoje: HOJE }), { referencia: null, dias: null, defasado: false });
});

test('30 dias não é defasado', () => {
  const r = avaliarDefasagem({ graus: [{ atualizado_em: '2026-11-14T12:00:00Z' }], datajudAtualizadoEm: null, hoje: HOJE });
  assert.equal(r.dias, 30);
  assert.equal(r.defasado, false);
});

test('31 dias é defasado', () => {
  const r = avaliarDefasagem({ graus: [{ atualizado_em: '2026-11-13T12:00:00Z' }], datajudAtualizadoEm: null, hoje: HOJE });
  assert.equal(r.dias, 31);
  assert.equal(r.defasado, true);
});

test('grau com atualizado_em nulo é ignorado', () => {
  const r = avaliarDefasagem({ graus: [{ atualizado_em: null }, { atualizado_em: '2026-12-01T12:00:00Z' }], datajudAtualizadoEm: '2026-01-01T12:00:00Z', hoje: HOJE });
  assert.equal(r.referencia, '2026-12-01');
});

test('o dia da referência é o do fuso do escritório, não o UTC', () => {
  // 01:00 UTC de 15/11 ainda é 14/11 em São Paulo: 30 dias, não defasado
  const r = avaliarDefasagem({ graus: [{ atualizado_em: '2026-11-15T01:00:00Z' }], datajudAtualizadoEm: null, hoje: HOJE });
  assert.equal(r.referencia, '2026-11-14');
  assert.equal(r.defasado, false);
});

// ---------- integração com analisarProcesso() ----------
// tribunal fora de tribunais_sistemas: o aviso fala "no sistema do tribunal"
let banco;
after(() => banco?.fechar());

test('analisarProcesso: DataJud defasado troca "Sem movimentação" pelo aviso', async () => {
  banco = await abrirBancoDeTeste();
  const id = await banco.criarProcesso({ tribunal: 'tribunal-exemplo', graus: [{ grau: 'G1', atualizado_em: '2026-08-19T12:00:00.000Z' }], datajudAtualizadoEm: '2026-08-19T12:00:00Z' });
  await banco.criarMovimentacao(id, '2025-11-10T12:00:00Z');
  const a = await banco.analisar(id, HOJE);
  assert.ok(a.alertas.includes('O DataJud só tem dados deste processo até 19/08/2026 (há 117 dias). Andamentos posteriores não aparecem aqui: confira no sistema do tribunal.'), JSON.stringify(a.alertas));
  assert.ok(!a.alertas.some((x) => x.includes('Sem movimentação há')), JSON.stringify(a.alertas));
  assert.equal(a.situacao.dias_sem_movimentacao, null);
  assert.deepEqual(a.situacao.datajud, { atualizado_em: '2026-08-19', dias: 117, defasado: true });
  assert.doesNotMatch(a.resumo.texto, /sem movimenta/i);
  assert.doesNotMatch(a.resumo.texto, /\(hoje\)|dias atrás/, 'sem idade inventada no resumo');
});

test('analisarProcesso: DataJud em dia e processo parado continua com "Sem movimentação"', async () => {
  const id = await banco.criarProcesso({ tribunal: 'tribunal-exemplo', graus: [{ grau: 'G1', atualizado_em: '2026-12-10T12:00:00.000Z' }] });
  await banco.criarMovimentacao(id, '2026-08-01T12:00:00Z');
  const a = await banco.analisar(id, HOJE);
  assert.ok(a.alertas.includes('Sem movimentação há 135 dias.'), JSON.stringify(a.alertas));
  assert.equal(a.situacao.dias_sem_movimentacao, 135);
  assert.deepEqual(a.situacao.datajud, { atualizado_em: '2026-12-10', dias: 4, defasado: false });
});

test('analisarProcesso: sem datas do DataJud mantém o comportamento atual', async () => {
  const id = await banco.criarProcesso({ tribunal: 'tribunal-exemplo' });
  await banco.criarMovimentacao(id, '2026-08-01T12:00:00Z');
  const a = await banco.analisar(id, HOJE);
  assert.ok(a.alertas.includes('Sem movimentação há 135 dias.'), JSON.stringify(a.alertas));
  assert.equal(a.situacao.dias_sem_movimentacao, 135);
  assert.deepEqual(a.situacao.datajud, { atualizado_em: null, dias: null, defasado: false });
});

test('analisarProcesso: não encontrado no DataJud mantém o alerta existente', async () => {
  const id = await banco.criarProcesso({ tribunal: 'tribunal-exemplo', encontrado: false });
  const a = await banco.analisar(id, HOJE);
  assert.ok(a.alertas.some((x) => x.startsWith('O DataJud ainda não tem este processo')), JSON.stringify(a.alertas));
  assert.equal(a.situacao.datajud.defasado, false);
});
