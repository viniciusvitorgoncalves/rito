# Defasagem do DataJud, sistema do processo e publicações legíveis: desenho

Data: 2026-12-14 · Branch: `auditoria-seguranca` · Status: **aguardando aprovação**

## Por que

A Larissa tem processos que andam no eproc do TRF6 e o Rito não mostra os andamentos recentes. A causa é a fonte: o
DataJud do TRF6 está atrasado e irregular, e o painel apresenta esse atraso como se fosse a realidade
("Sem movimentação há 399 dias"). Quem acompanha prazos pode concluir que um processo está parado quando está andando.

Evidência (consulta à API pública do DataJud, 14/12/2026):

| Processo | Tribunal/sistema real | DataJud atualizado em | Último ato no DataJud | No eproc |
|---|---|---|---|---|
| 6000575-33.2025.4.06.3812 | TRF6 / eproc | 19/08/2026 (nos 3 graus) | 10/11/2025 | eventos até 25/11/2026 |
| 1001200-36.2022.4.06.3820 | TRF6 / eproc | 13/10/2026 | 14/09/2026 | eventos até 10/12/2026 (RPV paga, levantamentos, decurso de prazo) |

Nos dois, o DataJud devolve `sistema: Projudi`, que está errado. O DJEN continua funcionando: a intimação de 27/11/2026
chegou. Faltam os atos que não são intimação (juntadas, depósitos, decurso de prazo).

Defeito à parte, visto no mesmo processo: o texto das publicações do DJEN aparece como HTML cru
(`<!DOCTYPE html PUBLIC...`) na linha do tempo e no cartão "Intimações".

## Metas

1. O painel diz a verdade sobre a idade do dado do DataJud e manda conferir no sistema do tribunal.
2. Cada processo mostra o sistema em que tramita (PJe, eproc, e-SAJ...), a partir do mapa do próprio Rito.
3. Processo de eproc tem atalho "Abrir no eproc".
4. O texto das publicações do DJEN é legível.

## Não metas

- Ler o eproc automaticamente. O MNI do TRF6 só é liberado a órgãos, por ofício, e o acesso ao eproc exige
  autenticação em dois fatores. Não guardamos senha nem certificado da Larissa para o eproc.
- Domicílio Judicial Eletrônico: desde a Resolução CNJ 569/2024 ele trata só de intimações pessoais às partes; as de
  advogado ficam no DJEN, que o Rito já lê.
- "Colar do eproc" (importar a tabela de Eventos): **segunda etapa**, com desenho próprio depois que a Larissa usar
  esta primeira.
- Extrair prazo do texto do DJEN e avisar quando uma OAB monitorada é excluída do processo: ideias para depois.

## Anti-metas (seria falha mesmo funcionando)

- Mostrar "Sem movimentação há N dias" quando o dado do DataJud está defasado.
- Mostrar como sistema do processo o que o DataJud informa.
- Alterar o texto original da publicação guardado no banco (a chave de deduplicação depende dele).
- Pôr qualquer endereço de consulta sem fonte oficial conferida.

## Abordagens consideradas

- **A (escolhida): sinal honesto + atalho.** Barata, sem dado novo, corrige o risco hoje.
- **B: A + "colar do eproc".** Completa a linha do tempo, mas depende de a Larissa colar processo a processo. Fica como
  segunda etapa.
- **C: robô com credencial dela.** Descartada: sem MNI individual no TRF6, exige 2FA, e senha de advogado no servidor
  é risco alto.

## Decisões

1. **Defasagem.** A API do processo já devolve `datajud_atualizado_em` e `graus[].atualizado_em`. A referência é o maior
   `atualizado_em` entre os graus (se não houver, `datajud_atualizado_em`). Constante `DATAJUD_DEFASADO_DIAS = 30`
   (minha escolha, ajustável). Dado defasado quando a referência tem mais de 30 dias.
   - Defasado: `analise.js` **não** emite "Sem movimentação há N dias" e emite no lugar:
     "O DataJud só tem dados deste processo até DD/MM/AAAA (há N dias). Andamentos posteriores não aparecem aqui:
     confira no eproc." (no lugar de "eproc", o nome do sistema do tribunal; "no sistema do tribunal" se desconhecido).
   - Sem referência (processo ainda não consultado): comportamento atual.
   - Em dia: comportamento atual.
2. **Sistema do processo.** Campo novo `sistema` (`{ codigo, nome }`) na ficha, lido de `tribunais_sistemas.sistemas[0]`
   pela sigla do tribunal do processo. Selo discreto no cabeçalho ("eproc"). Tribunal fora da tabela ou sem sistema:
   sem selo. Nunca se usa `sistema` do DataJud. Observação da tabela (ex.: "PJe legado só consulta") aparece só como
   dica ao passar o mouse.
3. **Abrir no eproc.** Coluna nova `url_consulta text` em `tribunais_sistemas` (migração 023), preenchida só onde a
   fonte oficial foi conferida: TRF6 = `https://portal.trf6.jus.br/consulta-eproc/` (conferido em 14/12/2026). Botão só
   aparece se o sistema principal for eproc **e** houver `url_consulta`; copia o número CNJ formatado e abre a página
   em nova aba (`noopener`). A URL tem de ser https e de domínio `.jus.br` (teste).
4. **Publicação legível.** Módulo novo `api/src/texto-publicacao.js` com `textoDaPublicacao(bruto: string | null): string`:
   descarta doctype, `<head>`, `<style>` e `<script>`, troca quebras de bloco por quebra de linha, remove as demais tags,
   decodifica entidades e reduz espaços. Usado **na saída** (API de intimações e linha do tempo); o `texto` guardado fica
   intacto. O painel continua exibindo como texto puro, nunca como HTML.

## O que fica para quem implementa

Onde exatamente aplicar `textoDaPublicacao` nas respostas, o desenho visual do selo e do aviso (seguir o estilo dos
alertas e selos existentes) e os nomes de teste.

## Casos de borda (cada um com teste)

- Processo sem `atualizado_em` em nenhum grau.
- Processo em segredo de justiça ou não encontrado no DataJud (alertas existentes continuam valendo).
- Tribunal ausente de `tribunais_sistemas`, ou com `sistemas` vazio.
- Tribunal com dois sistemas (TRF6: `{eproc,pje}`): vale o primeiro.
- HTML com entidades (`&aacute;`, `&nbsp;`), acentos, tags quebradas, texto nulo e texto muito longo (200 000 caracteres).
- Texto que já vem sem HTML: sai igual.
- Limite do prazo: exatamente 30 dias não é defasado; 31 é.

## Escolhas minhas, para você corrigir

- Limiar de 30 dias.
- Redação do aviso.
- `url_consulta` preenchida só para o TRF6; os outros tribunais ficam sem botão até haver fonte conferida.
