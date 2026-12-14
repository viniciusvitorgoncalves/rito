// Texto das publicações do DJEN: o DJEN manda HTML completo (doctype, <style>...) e o painel mostrava o código cru.
// A limpeza é só na saída; o texto guardado não muda. Só dados fictícios.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { textoDaPublicacao } from '../src/texto-publicacao.js';
import { abrirBancoDeTeste } from './apoio-analise.js';

const HTML = '<!DOCTYPE html PUBLIC "-//W3C//DTD HTML 4.01//EN" "http://www.w3.org/TR/html4/strict.dat"><html><head><style>body{padding:10px}</style></head><body><p>Ato ordinatório</p><script>x()</script></body></html>';

test('remove doctype, head, style e script', () => {
  assert.equal(textoDaPublicacao(HTML), 'Ato ordinatório');
});

test('quebras de bloco viram quebra de linha', () => {
  assert.equal(textoDaPublicacao('<p>Linha 1</p><p>Linha 2</p>'), 'Linha 1\nLinha 2');
});

test('decodifica entidades', () => {
  assert.equal(textoDaPublicacao('Intima&ccedil;&atilde;o&nbsp;pessoal &amp; &#233;&#xE9;'), 'Intimação pessoal & éé');
});

test('texto sem HTML sai igual', () => {
  assert.equal(textoDaPublicacao('Texto simples, sem marcação.'), 'Texto simples, sem marcação.');
});

test("nulo, indefinido e vazio dão ''", () => {
  assert.equal(textoDaPublicacao(null), '');
  assert.equal(textoDaPublicacao(undefined), '');
  assert.equal(textoDaPublicacao(''), '');
});

test('tag quebrada não vaza código', () => {
  assert.ok(!textoDaPublicacao('Antes <b texto depois').includes('<'));
});

test('texto de 200000 caracteres', () => {
  const longo = ('<p>Parte Exemplo &amp; outra &aacute; <b>negrito</b></p>').repeat(4000).slice(0, 200000);
  const t0 = Date.now();
  const t = textoDaPublicacao(longo);
  assert.ok(Date.now() - t0 < 1000, `demorou ${Date.now() - t0} ms`);
  assert.ok(t.length > 0 && !t.includes('<p>'));
});

let banco;
after(() => banco?.fechar());

test('linha do tempo: resumo legível mesmo com cabeçalho HTML maior que 600 caracteres', async () => {
  banco = await abrirBancoDeTeste();
  const id = await banco.criarProcesso();
  const estilo = `<style>${'p'.repeat(800 - '<style></style>'.length)}</style>`; // 800 caracteres de <style>
  await banco.criarIntimacao(id, estilo + HTML);
  const a = await banco.analisar(id, '2026-12-14');
  const pub = a.linha_do_tempo.find((e) => e.origem === 'djen');
  assert.equal(pub.resumo, 'Ato ordinatório');
});
