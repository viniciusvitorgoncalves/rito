// Sistema eletrônico em que o processo tramita (PJe, eproc, e-SAJ...), pelo mapa do próprio Rito (tribunais_sistemas,
// migracoes/021). Nunca pelo campo "sistema" do DataJud: para o TRF6 ele diz "Projudi" em processos do eproc.
import { linha } from './db.js';

export const NOME_SISTEMA = { pje: 'PJe', eproc: 'eproc', esaj: 'e-SAJ', projudi: 'Projudi', outro: 'sistema próprio' };

/**
 * { codigo, nome, url_consulta, observacao } do sistema principal (o primeiro da lista) do tribunal, ou null se o
 * tribunal não está na tabela ou não tem sistema cadastrado.
 */
export async function sistemaDoProcesso(tribunal) {
  if (!tribunal) return null;
  const t = await linha('SELECT sistemas, url_consulta, observacao FROM tribunais_sistemas WHERE sigla = lower($1)', [String(tribunal)]);
  const codigo = t?.sistemas?.[0];
  if (!codigo) return null;
  return { codigo, nome: NOME_SISTEMA[codigo] || codigo, url_consulta: t.url_consulta || null, observacao: t.observacao || null };
}
