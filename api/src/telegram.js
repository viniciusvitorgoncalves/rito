// Canal Telegram: validações e construção da mensagem. Sem I/O (facilita testes unitários).
const TOKEN_RE = /^\d{6,12}:[A-Za-z0-9_-]{30,50}$/;
const CHAT_RE = /^-?\d{5,20}$/;

export const tokenValido = (t) => TOKEN_RE.test(String(t ?? ''));
export const chatValido = (c) => CHAT_RE.test(String(c ?? ''));

// Monta o texto que chega ao celular: só contagem e link, nunca dados do processo.
export function mensagemTelegram(evento, itens, urlPublica) {
  let texto;
  if (evento === 'intimacao.nova') {
    const n = itens.reduce((s, d) => s + (Array.isArray(d.intimacoes) ? d.intimacoes.length : (Number(d.novas) || 0)), 0);
    texto = n === 1 ? 'Rito: 1 intimação nova.' : `Rito: ${n} intimações novas.`;
  } else if (evento === 'processo.movimentacao_nova') {
    const n = itens.reduce((s, d) => s + (Number(d.novas) || 0), 0);
    texto = n === 1
      ? 'Rito: 1 movimentação nova em processo acompanhado.'
      : `Rito: ${n} movimentações novas em processos acompanhados.`;
  } else if (evento === 'lead.novo') {
    // só a contagem: nome, telefone e mensagem do contato ficam no painel
    texto = itens.length === 1 ? 'Rito: 1 contato novo pelo site.' : `Rito: ${itens.length} contatos novos pelo site.`;
  } else if (evento === 'teste') {
    return 'Rito: teste do aviso por Telegram. Se você recebeu esta mensagem, está funcionando.';
  } else {
    texto = `Rito: evento ${evento}.`;
  }
  if (urlPublica) texto += ` Abra o painel: ${urlPublica}`;
  return texto;
}

export const corpoEnvio = (chatId, texto) =>
  JSON.stringify({ chat_id: chatId, text: texto, disable_web_page_preview: true });

// A URL nunca vem do usuário: destino fixo. TELEGRAM_API_BASE só vale com WEBHOOK_PERMITIR_LOCAL=1 (testes).
export function urlEnvio(token) {
  const base = process.env.WEBHOOK_PERMITIR_LOCAL === '1' && process.env.TELEGRAM_API_BASE
    ? process.env.TELEGRAM_API_BASE
    : 'https://api.telegram.org';
  return `${base}/bot${token}/sendMessage`;
}

// Garante que o token não vaze em colunas de erro ou logs.
export const limparErro = (erro, token) => (erro == null ? null : String(erro).split(token).join('***'));
