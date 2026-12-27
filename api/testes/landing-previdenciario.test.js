// Conteúdo da landing da advocacia previdenciária: textos, links e retrato, lidos como arquivo (sem servidor).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, statSync } from 'node:fs';

const raiz = new URL('../../landing/', import.meta.url);
const ler = (arq) => readFileSync(new URL(arq, raiz), 'utf8');
const html = ler('index.html');
const privacidade = ler('privacidade.html');
const config = ler('config.js');

// contatos: os do config.js são a referência; as páginas têm de repetir os mesmos
const doConfig = (campo) => config.match(new RegExp(`\\b${campo}: '([^']+)'`))?.[1];
const WHATSAPP = doConfig('whatsapp');
const EMAIL = doConfig('email');
const AREAS = [
  'Aposentadorias',
  'Benefícios por incapacidade',
  'Revisões',
  'BPC/LOAS',
  'Auxílio-acidente',
  'Pensão por morte',
  'Salário-maternidade',
];
const AREAS_ANTIGAS = ['Família', 'Trabalhista', 'Contratos', 'Consumidor'];
const RESTOS_DO_MODELO = [
  /Seu Escritório/i, /Sua Cidade/i, /5500000000000/, /seuescritorio\.adv\.br/, /Dr\. Nome Sobrenome/, /OAB\/UF 000/, /previa\.jpg/,
];

const semEspacos = (s) => s.replace(/\s+/g, ' ').trim();
const textoVisivel = (pagina) => semEspacos(
  pagina
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<(script|style)[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
);
const secao = (id) => {
  const inicio = html.indexOf(`id="${id}"`);
  assert.ok(inicio > 0, `seção #${id} não encontrada`);
  return html.slice(inicio, html.indexOf('</section>', inicio));
};

// Largura e altura gravadas no cabeçalho do WebP (formatos VP8 com perdas e VP8X estendido).
function medidasWebp(buf) {
  assert.equal(buf.toString('ascii', 0, 4), 'RIFF');
  assert.equal(buf.toString('ascii', 8, 12), 'WEBP');
  const bloco = buf.toString('ascii', 12, 16);
  if (bloco === 'VP8 ') return { largura: buf.readUInt16LE(26) & 0x3fff, altura: buf.readUInt16LE(28) & 0x3fff };
  if (bloco === 'VP8X') return { largura: buf.readUIntLE(24, 3) + 1, altura: buf.readUIntLE(27, 3) + 1 };
  throw new Error(`formato WebP não previsto no teste: ${bloco}`);
}

test('landing: config.js traz os dados reais', () => {
  assert.match(WHATSAPP, /^55\d{11}$/);
  assert.match(config, /escritorio: 'Larissa Resende advocacia'/);
  assert.match(EMAIL, /^[^@\s]+@[^@\s]+\.[^@\s]+$/);
  assert.match(config, /oab: '[^']*181929[^']*127852[^']*'/);
  for (const resto of [/Seu Escritório/i, /Sua Cidade/i, /5500000000000/, /seuescritorio/]) {
    assert.doesNotMatch(config, resto);
  }
});

test('landing: nenhum resto do modelo no HTML', () => {
  for (const [nome, pagina] of [['index.html', html], ['privacidade.html', privacidade]]) {
    for (const resto of RESTOS_DO_MODELO) assert.doesNotMatch(pagina, resto, `${nome} ainda tem ${resto}`);
  }
});

test('landing: links de WhatsApp sem JavaScript', () => {
  const links = [...html.matchAll(/href="https:\/\/wa\.me\/([^"?]*)/g)].map((m) => m[1]);
  assert.ok(links.length >= 2, `esperava ao menos 2 links de WhatsApp, achei ${links.length}`);
  for (const numero of links) assert.equal(numero, WHATSAPP);
  // os mesmos elementos recebem a mensagem pronta pelo pagina.js
  assert.equal(links.length, (html.match(/data-cfg-wa=/g) || []).length);
});

test('landing: as sete áreas, nesta ordem', () => {
  const titulos = [...secao('areas').matchAll(/<h3>([^<]*)<\/h3>/g)].map((m) => m[1].trim());
  assert.deepEqual(titulos, AREAS);

  const faixa = html.match(/<div class="faixa"[\s\S]*?<\/div>/)[0];
  const palavras = textoVisivel(faixa).split('✦').map((s) => s.trim()).filter(Boolean);
  assert.deepEqual(palavras.slice(0, AREAS.length), AREAS);
  assert.ok(palavras.every((p) => AREAS.includes(p)), `palavra fora das áreas na faixa: ${palavras}`);

  const select = html.match(/<select[^>]*name="area"[\s\S]*?<\/select>/)[0];
  const opcoes = [...select.matchAll(/<option value="([^"]*)">([^<]*)<\/option>/g)].filter((m) => m[1]).map((m) => m[2]);
  assert.deepEqual(opcoes, [...AREAS, 'Outro assunto']);

  for (const antiga of AREAS_ANTIGAS) {
    assert.ok(!titulos.includes(antiga) && !palavras.includes(antiga) && !opcoes.includes(antiga), `${antiga} ainda aparece como área`);
  }
});

test('landing: texto de apresentação aprovado', () => {
  const texto = semEspacos(html);
  // palavra por palavra, como aprovado no desenho
  for (const paragrafo of [
    'Aos 10 anos de idade, decidi que seguiria a carreira jurídica. Cresci com o direito previdenciário dentro de casa: meu pai é servidor do INSS desde os 18 anos, e eu ouvia, desde pequena, sobre as dificuldades e a burocracia que tantas pessoas enfrentam para conseguir um benefício.',
    'Na faculdade, tive certeza de que era esse o meu caminho. Ao me formar, me especializei em Direito Previdenciário para poder atender, com dedicação, as necessidades de quem depende do INSS.',
    'Desde então, atuo exclusivamente nessa área e sigo estudando todos os dias, porque as regras mudam e quem precisa de orientação merece uma advogada atualizada.',
    'Sou também esposa e mãe, e é com esse olhar de família que recebo cada pessoa que chega até mim.',
    'Cresci ouvindo sobre a burocracia que tantas pessoas enfrentam para conseguir um benefício.',
  ]) assert.ok(texto.includes(paragrafo), `falta: ${paragrafo.slice(0, 50)}…`);
  for (const trecho of ['PUC Minas', 'Legale Educacional', 'FAVENI']) assert.ok(texto.includes(trecho), `falta ${trecho}`);
  assert.ok(!texto.includes('da melhor forma possível'));
});

test('landing: sem linguagem proibida pela OAB', () => {
  const proibida = /garant|prometemos|grátis|gratuit|sem custo|preço|taxa de sucesso|vitória|ganhamos/i;
  for (const [nome, pagina] of [['index.html', html], ['privacidade.html', privacidade]]) {
    const achado = textoVisivel(pagina).match(proibida);
    assert.equal(achado, null, `${nome}: "${achado?.[0]}"`);
  }
  const rodape = html.match(/<footer class="rodape">[\s\S]*?<\/footer>/)[0];
  assert.ok(rodape.includes('Provimento 205/2021'));
  const visivel = textoVisivel(html);
  assert.match(visivel, /online/i);
  assert.match(visivel, /9h às 18h/);
});

test('landing: retrato é o da Larissa', () => {
  const foto = new URL('fotos/foto-5.webp', raiz);
  const tamanho = statSync(foto).size;
  assert.ok(tamanho > 10 * 1024 && tamanho < 300 * 1024, `tamanho inesperado: ${tamanho}`);
  assert.deepEqual(medidasWebp(readFileSync(foto)), { largura: 539, altura: 713 });
  const img = html.match(/<img[^>]*data-foto="foto-5"[^>]*>/)[0];
  assert.match(img, /width="539"/);
  assert.match(img, /height="713"/);
  const creditos = ler('CREDITOS.md');
  assert.doesNotMatch(creditos, /Pexels 8112126/, 'CREDITOS.md ainda credita o retrato ao banco de imagens');
});

test('landing: title e description', () => {
  const titulo = html.match(/<title>([^<]*)<\/title>/)[1];
  assert.ok(titulo.includes('Larissa Resende advocacia') && titulo.includes('Previdenciário'), titulo);
  const descricao = html.match(/<meta name="description" content="([^"]*)">/)[1];
  assert.ok(descricao.length >= 70 && descricao.length <= 170, `descrição com ${descricao.length} caracteres`);
  assert.ok(html.includes('<link rel="canonical" href="https://larissaresendeadv.com/">'));
});

const SITE = 'https://larissaresendeadv.com/';
const meta = (atributo, nome) => {
  const m = html.match(new RegExp(`<meta ${atributo}="${nome.replace(/[.:]/g, '\\$&')}" content="([^"]*)">`));
  assert.ok(m, `falta <meta ${atributo}="${nome}">`);
  return m[1];
};

test('landing: compartilhamento (Open Graph e Twitter)', () => {
  const titulo = html.match(/<title>([^<]*)<\/title>/)[1];
  const descricao = meta('name', 'description');
  assert.equal(meta('property', 'og:type'), 'website');
  assert.equal(meta('property', 'og:locale'), 'pt_BR');
  assert.equal(meta('property', 'og:title'), titulo);
  assert.equal(meta('property', 'og:description'), descricao);
  assert.equal(meta('property', 'og:url'), SITE);
  assert.equal(meta('name', 'twitter:card'), 'summary_large_image');

  const imagem = meta('property', 'og:image');
  assert.ok(imagem.startsWith(`${SITE}fotos/`), `og:image precisa ser absoluta em ${SITE}fotos/: ${imagem}`);
  const arquivo = new URL(imagem.slice(SITE.length), raiz);
  const tamanho = statSync(arquivo).size; // falha se a imagem não existir no disco
  assert.ok(tamanho > 0 && tamanho <= 300 * 1024, `og:image com ${tamanho} bytes`);
});

test('landing: dados estruturados (JSON-LD)', () => {
  const blocos = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)];
  assert.equal(blocos.length, 1, 'esperava um único bloco JSON-LD');
  const bruto = blocos[0][1];
  const dados = JSON.parse(bruto);
  assert.equal(dados['@context'], 'https://schema.org');
  assert.ok(['LegalService', 'Attorney'].includes(dados['@type']), dados['@type']);
  assert.equal(dados.name, 'Larissa Resende advocacia');
  assert.equal(dados.url, SITE);
  assert.equal(dados.email, EMAIL);
  assert.equal(dados.telephone.replace(/\D/g, ''), WHATSAPP);
  assert.equal(dados.areaServed, 'BR');
  assert.deepEqual(dados.knowsAbout, AREAS);
  assert.equal(dados.description, meta('name', 'description'));
  for (const chave of ['priceRange', 'address', 'aggregateRating', 'review', 'offers']) {
    assert.ok(!(chave in dados), `JSON-LD não deve ter ${chave}`);
  }
  assert.doesNotMatch(bruto, /preç|grát|gratuit|garant/i);
});

test('landing: toda <img> tem alt; só o retrato tem alt descritivo', () => {
  for (const [nome, pagina] of [['index.html', html], ['privacidade.html', privacidade]]) {
    for (const [img] of pagina.matchAll(/<img\b[^>]*>/g)) {
      assert.match(img, /\salt="[^"]*"/, `${nome}: <img> sem alt: ${img}`);
      if (img.includes('data-foto="foto-5"')) assert.match(img, /alt="Retrato de Larissa Resende[^"]+"/);
      else assert.match(img, /\salt=""/, `${nome}: imagem decorativa com alt preenchido: ${img}`);
    }
  }
});

test('landing: rodapé com privacidade, Provimento 205/2021 e imagens ilustrativas', () => {
  const rodape = html.match(/<footer class="rodape">[\s\S]*?<\/footer>/)[0];
  assert.match(rodape, /<a href="privacidade\.html">Política de privacidade<\/a>/);
  assert.ok(textoVisivel(rodape).includes(
    'Informações de caráter geral, nos termos do Provimento 205/2021 da OAB. Não há promessa de resultado.'
  ));
  assert.ok(textoVisivel(rodape).includes('Imagens ilustrativas'));
  assert.doesNotMatch(rodape, /CREDITOS\.md/);
});

test('landing: os scripts escritos nas páginas estão liberados na política (CSP) dos modelos do Caddy', () => {
  const lerRaiz = (arq) => readFileSync(new URL(`../../${arq}`, import.meta.url), 'utf8');
  const modelos = [lerRaiz('api/implantacao/site.caddy'), lerRaiz('INSTALAR.md')];
  for (const pagina of [html, privacidade, ler('planejamento/index.html')]) {
    for (const [, script] of pagina.matchAll(/<script>([\s\S]*?)<\/script>/g)) {
      const hash = `'sha256-${createHash('sha256').update(script).digest('base64')}'`;
      for (const modelo of modelos) assert.ok(modelo.includes(hash), `falta ${hash} no modelo do Caddy`);
    }
    assert.doesNotMatch(pagina, /\son[a-z]+="|\sstyle="|<style/i, 'a política recusa evento e estilo escritos no HTML');
  }
});
