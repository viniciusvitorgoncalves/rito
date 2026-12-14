// Defasagem do DataJud. O DataJud de alguns tribunais (ex.: TRF6/eproc) chega com meses de atraso, e o painel mostrava
// esse atraso como se fosse o processo parado ("Sem movimentação há 399 dias"). Quem acompanha prazo pode concluir
// que nada anda quando o processo está andando no sistema do tribunal. Aqui se mede a idade do dado; analise.js decide
// o que dizer.

/** Mais que isso (em dias) sem atualização do DataJud: o dado é tratado como defasado. 30 dias exatos ainda não é. */
export const DATAJUD_DEFASADO_DIAS = 30;

const FUSO = () => process.env.APP_TIMEZONE || 'America/Sao_Paulo';
/** Dia (AAAA-MM-DD) de um instante, no fuso do escritório. */
export const diaLocal = (ts) => new Date(ts).toLocaleDateString('en-CA', { timeZone: FUSO() });
/** Dias inteiros entre dois dias AAAA-MM-DD (meio-dia UTC: sem efeito de horário de verão). */
export const diasDesde = (iso, hoje) => Math.round((Date.parse(`${hoje}T12:00:00Z`) - Date.parse(`${iso}T12:00:00Z`)) / 86400000);
const dm = (iso) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;

const instante = (v) => {
  if (v === null || v === undefined || v === '') return null;
  const ms = v instanceof Date ? v.getTime() : Date.parse(v);
  return Number.isFinite(ms) ? ms : null;
};

/**
 * Idade do dado do DataJud. A referência é a atualização mais recente entre os graus (cada grau tem a sua) ou, se
 * nenhum grau tiver data, a do processo. Sem nenhuma data (processo ainda não consultado): não é defasado.
 */
export function avaliarDefasagem({ graus, datajudAtualizadoEm, hoje }) {
  const dosGraus = (Array.isArray(graus) ? graus : []).map((g) => instante(g?.atualizado_em)).filter((ms) => ms !== null);
  const ms = dosGraus.length ? Math.max(...dosGraus) : instante(datajudAtualizadoEm);
  if (ms === null) return { referencia: null, dias: null, defasado: false };
  const referencia = diaLocal(ms);
  const dias = diasDesde(referencia, hoje);
  return { referencia, dias, defasado: dias > DATAJUD_DEFASADO_DIAS };
}

/** Aviso para o processo com DataJud defasado. nomeSistema: "eproc", "PJe"...; sem ele, "sistema do tribunal". */
export function avisoDefasagem({ referencia, dias }, nomeSistema = null) {
  return `O DataJud só tem dados deste processo até ${dm(referencia)} (há ${dias} dias). Andamentos posteriores não aparecem aqui: `
    + `confira no ${nomeSistema || 'sistema do tribunal'}.`;
}
