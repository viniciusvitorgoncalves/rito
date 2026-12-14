// Texto legível de uma publicação do DJEN. O DJEN manda o ato como página HTML inteira (doctype, <head>, <style>), e
// o painel mostrava esse código cru. A limpeza é só na SAÍDA: o texto guardado em intimacoes não muda, porque a chave
// de deduplicação (chave_texto) é calculada sobre ele. O resultado é texto puro; o painel nunca o exibe como HTML.
//
// Sem biblioteca: as expressões abaixo terminam em "fechamento OU fim do texto", então uma tag aberta sem fechar
// consome o resto em uma passada só (nada de varrer o texto de novo a cada "<", que ficaria lento em 200 mil caracteres).

const NOMEADAS = {
  nbsp: ' ', amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", ordm: 'º', ordf: 'ª', sect: '§', deg: '°',
  aacute: 'á', eacute: 'é', iacute: 'í', oacute: 'ó', uacute: 'ú', Aacute: 'Á', Eacute: 'É', Iacute: 'Í', Oacute: 'Ó', Uacute: 'Ú',
  agrave: 'à', Agrave: 'À', acirc: 'â', ecirc: 'ê', ocirc: 'ô', Acirc: 'Â', Ecirc: 'Ê', Ocirc: 'Ô',
  atilde: 'ã', otilde: 'õ', Atilde: 'Ã', Otilde: 'Õ', ccedil: 'ç', Ccedil: 'Ç', uuml: 'ü', Uuml: 'Ü',
};

function entidade(original, corpo) {
  if (corpo[0] === '#') {
    const n = corpo[1] === 'x' || corpo[1] === 'X' ? parseInt(corpo.slice(2), 16) : parseInt(corpo.slice(1), 10);
    return n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : original;
  }
  return Object.hasOwn(NOMEADAS, corpo) ? NOMEADAS[corpo] : original; // desconhecida: fica como veio
}

/** Texto puro de uma publicação (HTML ou não). '' para nulo, indefinido ou vazio. */
export function textoDaPublicacao(bruto) {
  if (bruto === null || bruto === undefined) return '';
  let s = String(bruto);
  if (!s) return '';
  s = s
    .replace(/<!--[\s\S]*?(?:-->|$)/g, '')
    .replace(/<!doctype[^>]*(?:>|$)/gi, '')
    .replace(/<(head|style|script)\b[\s\S]*?(?:<\/\1\s*>|$)/gi, '')
    // blocos viram quebra de linha; as demais tags (inclusive aberta sem fechar) somem
    .replace(/<\/?(?:p|br|div|tr|li|h[1-6])\b[^>]*(?:>|$)/gi, '\n')
    .replace(/<\/?[a-z!?][^>]*(?:>|$)/gi, '')
    .replace(/&(#[xX][0-9a-fA-F]{1,6}|#\d{1,7}|[a-zA-Z][a-zA-Z0-9]{1,31});/g, entidade)
    .replace(/\r\n?/g, '\n');
  return s.split('\n')
    .map((l) => l.replace(/[^\S\n]+/g, ' ').trim())
    .join('\n')
    // abrir e fechar um bloco dá duas quebras seguidas: fica uma só
    .replace(/\n{2,}/g, '\n')
    .trim();
}
