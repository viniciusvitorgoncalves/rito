# Defasagem do DataJud, sistema do processo e publicações legíveis: plano de implementação

> **Para quem executa:** use superpowers:executing-plans (ou subagent-driven-development) e siga tarefa por tarefa. Os passos usam caixas de seleção (`- [ ]`).

**Objetivo:** o painel avisa quando o DataJud está defasado, mostra o sistema do processo com atalho "Abrir no eproc" e exibe o texto das publicações do DJEN sem HTML.

**Arquitetura:** três módulos pequenos e puros em `api/src` (`texto-publicacao.js`, `defasagem.js`, `sistema-processo.js`), ligados em `analisarProcesso()` (`api/src/analise.js`) e nas saídas de intimações; uma migração; ajustes em `painel/src/pages/ProcessoAberto.tsx`. Nenhum dado novo é coletado.

**Tecnologias:** Node sem framework, PostgreSQL (testes em PGlite, `cd api && npm test`), React/TypeScript/Vite (`cd painel && npm run build`).

**Desenho:** `docs/superpowers/specs/2026-12-14-eproc-defasagem-datajud-design.md` (leia antes de começar).

## Restrições globais

- **Nunca dê `git push`.** Um commit por tarefa, em `auditoria-seguranca`.
- Dados de teste **fictícios** (números CNJ inventados como `0000000-00.2026.4.06.0000`). Nunca usar processo, nome ou texto real de cliente.
- Textos de interface em português do Brasil. Comentários no estilo do repositório (português, explicando o porquê).
- Sem dependência nova. Instalar pacotes só com `--ignore-scripts`.
- O `texto` guardado em `intimacoes` **não muda** (a chave `chave_texto` depende dele): a limpeza é só na saída.
- Nunca usar o campo `sistema` que vem do DataJud (ele diz "Projudi" para processos do eproc).
- `url_consulta` só com fonte oficial conferida: https e domínio `.jus.br`.
- Não alterar nenhum texto aprovado da landing (`landing/`), que não faz parte desta mudança.

## Foco de revisão (entradas que o desenho implica e nenhum teste óbvio cobre)

1. Publicação cujo cabeçalho HTML (doctype, `<style>`) passa de 600 caracteres: o resumo não pode sair vazio por causa do `left(texto, 600)`.
2. Processo sem `atualizado_em` em nenhum grau: nem aviso de defasagem nem "Sem movimentação" inventado.
3. Limite de 30 dias (30 não é defasado, 31 é) e o dia calculado com `diaLocal`/`diasDesde`, não com `Date` cru.
4. Tribunal ausente de `tribunais_sistemas` ou com `sistemas` vazio: sem selo, sem botão, sem erro.
5. Texto com `<script>`, entidades (`&aacute;`, `&nbsp;`, `&#233;`) e tags quebradas sai como texto puro.

---

### Tarefa 1: Texto legível das publicações do DJEN

**Arquivos:**
- Criar: `api/src/texto-publicacao.js`
- Testar: `api/testes/texto-publicacao.test.js` (unidade) e um caso de integração seguindo o padrão de `api/testes/api.test.js`
- Modificar: `api/src/analise.js`, `api/src/rotas-intimacoes.js` (e qualquer outra saída que leve `intimacoes.texto` ao painel; ache com `grep -rn "texto" api/src | grep -i intim`)

**Interfaces:**
- Produz: `export function textoDaPublicacao(bruto: string | null | undefined): string`. Devolve `''` para nulo ou vazio.

- [ ] **Passo 0: commitar o desenho e este plano** (só documentação): `git add docs/superpowers/specs/2026-12-14-eproc-defasagem-datajud-design.md docs/superpowers/plans/2026-12-14-eproc-defasagem-datajud.md` e commit `docs: desenho e plano da defasagem do DataJud`.
- [ ] **Passo 1: testes que falham** em `api/testes/texto-publicacao.test.js`, com os nomes e asserções abaixo:
  - `remove doctype, head, style e script`: entrada `<!DOCTYPE html PUBLIC "-//W3C//DTD HTML 4.01//EN" "http://www.w3.org/TR/html4/strict.dat"><html><head><style>body{padding:10px}</style></head><body><p>Ato ordinatório</p><script>x()</script></body></html>` → `'Ato ordinatório'`.
  - `quebras de bloco viram quebra de linha`: `<p>Linha 1</p><p>Linha 2</p>` → `'Linha 1\nLinha 2'`.
  - `decodifica entidades`: `'Intima&ccedil;&atilde;o&nbsp;pessoal &amp; &#233;&#xE9;'` → `'Intimação pessoal & éé'`.
  - `texto sem HTML sai igual`: `'Texto simples, sem marcação.'` → o mesmo.
  - `nulo, indefinido e vazio dão ''`.
  - `tag quebrada não vaza código`: `'Antes <b texto depois'` não contém `<`.
  - `texto de 200000 caracteres` termina em tempo razoável (menos de 1 s) e não lança erro.
  - Integração: inserir uma intimação fictícia com o HTML do primeiro caso **precedido de 800 caracteres de `<style>`**; `analisarProcesso()` devolve `linha_do_tempo` com `resumo === 'Ato ordinatório'` (cobre o foco 1).
- [ ] **Passo 2: rodar e ver falhar:** `cd api && node --test testes/texto-publicacao.test.js`.
- [ ] **Passo 3: implementar `textoDaPublicacao`** em `api/src/texto-publicacao.js`. Sem biblioteca: descartar blocos `doctype/head/style/script` (sem diferenciar maiúsculas), trocar tags de bloco (`p`, `br`, `div`, `tr`, `li`, `h1`–`h6`) por `\n`, remover as demais tags (inclusive tag aberta sem fechar), decodificar entidades numéricas e uma tabela pequena de nomeadas (`nbsp amp lt gt quot apos` e as letras acentuadas do português), reduzir espaços repetidos por linha e mais de duas quebras seguidas, e aplicar `trim`. Entidade desconhecida fica como veio.
- [ ] **Passo 4: aplicar na saída.** Em `analise.js`, a consulta de `ints` hoje usa `left(i.texto, 600)`: troque para `left(i.texto, 20000)` e calcule `resumo = textoDaPublicacao(i.texto).replace(/\s+/g, ' ').trim().slice(0, 400)`. Em `rotas-intimacoes.js` (resumo da lista na linha 40, hoje `left(regexp_replace(...), 300)`, e o detalhe que devolve `texto`) faça a mesma limpeza em JavaScript depois da consulta e não devolva o bruto. Aplique também nas demais saídas encontradas no `grep` que cheguem ao painel; entradas internas (IA, deduplicação) ficam como estão.
- [ ] **Passo 5: rodar tudo:** `cd api && npm test` (todos passam, incluindo os existentes).
- [ ] **Passo 6: commit** `publicações do DJEN: texto legível na saída`.

---

### Tarefa 2: Aviso de defasagem do DataJud

**Arquivos:**
- Criar: `api/src/defasagem.js`
- Testar: `api/testes/defasagem-datajud.test.js`
- Modificar: `api/src/analise.js`

**Interfaces:**
- Consome: `diaLocal(ms)` e `diasDesde(dia, hoje)` já usados em `analise.js`.
- Produz:
  - `export const DATAJUD_DEFASADO_DIAS = 30`
  - `export function avaliarDefasagem({ graus, datajudAtualizadoEm, hoje }: { graus: Array<{ atualizado_em: string | null }> | null; datajudAtualizadoEm: string | Date | null; hoje: string }): { referencia: string | null; dias: number | null; defasado: boolean }` — `referencia` é o dia (`AAAA-MM-DD`) do maior `atualizado_em` entre os graus (ou `datajudAtualizadoEm` se nenhum grau tiver); sem nenhuma data: `{ referencia: null, dias: null, defasado: false }`.
  - Em `analisarProcesso()`: `situacao.datajud = { atualizado_em: string | null, dias: number | null, defasado: boolean }`.

- [ ] **Passo 1: testes que falham** (`avaliarDefasagem`): `referencia vem do grau mais recente`; `sem graus usa datajudAtualizadoEm`; `sem nenhuma data não é defasado e dias é null` (foco 2); `30 dias não é defasado` e `31 dias é defasado` (foco 3, com `hoje` fixo); `grau com atualizado_em nulo é ignorado`. Teste de integração em `analisarProcesso()` com `hoje` fixo:
  - processo defasado: `alertas` contém `O DataJud só tem dados deste processo até DD/MM/AAAA (há N dias). Andamentos posteriores não aparecem aqui: confira no sistema do tribunal.` (com a data e o N do caso) e **não** contém `Sem movimentação há`; `situacao.dias_sem_movimentacao` é `null`; `resumo.texto` não contém `sem movimenta` (sem diferença de maiúsculas);
  - processo em dia e parado há mais de 90 dias: continua com `Sem movimentação há N dias.` (comportamento atual preservado);
  - processo sem datas do DataJud: comportamento atual.
- [ ] **Passo 2: rodar e ver falhar.**
- [ ] **Passo 3: implementar** `avaliarDefasagem` em `api/src/defasagem.js` e ligar em `analise.js`: incluir `graus` e `datajud_atualizado_em` no `SELECT` de `processos`; quando `defasado`, não emitir `Sem movimentação…`, emitir o aviso acima, passar `parado: null` a `resumoRegras` e devolver `dias_sem_movimentacao: null`. Procure com `grep -rn "dias_sem_movimentacao\|Sem movimenta" api painel/src` qualquer outro lugar que apresente a idade do dado como verdade e trate do mesmo jeito. (O nome do sistema entra no aviso na Tarefa 3.)
- [ ] **Passo 4: rodar tudo:** `cd api && npm test`.
- [ ] **Passo 5: commit** `analise: aviso de defasagem do DataJud no lugar de "sem movimentação"`.

---

### Tarefa 3: Sistema do processo e URL de consulta

**Arquivos:**
- Criar: `api/migracoes/059_tribunais_url_consulta.sql`, `api/src/sistema-processo.js`
- Testar: `api/testes/sistema-processo.test.js`
- Modificar: `api/src/analise.js`, `api/src/defasagem.js` só se precisar do nome do sistema no aviso

**Interfaces:**
- Consome: tabela `tribunais_sistemas` (`sigla`, `sistemas text[]`, `observacao`, nova `url_consulta`).
- Produz:
  - `export const NOME_SISTEMA = { pje: 'PJe', eproc: 'eproc', esaj: 'e-SAJ', projudi: 'Projudi', outro: 'sistema próprio' }`
  - `export async function sistemaDoProcesso(tribunal: string | null): Promise<{ codigo: string; nome: string; url_consulta: string | null; observacao: string | null } | null>` — usa `lower(tribunal)` como `sigla` e o **primeiro** item de `sistemas`; `null` se o tribunal não existe, está vazio ou `sistemas` é vazio.
  - `analisarProcesso().processo.sistema` com esse formato.

- [ ] **Passo 1: testes que falham:** `TRF6 devolve eproc com a url oficial` (`'trf6'` e `'TRF6'`); `tribunal ausente da tabela devolve null`; `sistemas vazio devolve null` (foco 4); `a migração recusa url_consulta em http` e `recusa domínio fora de .jus.br` (a restrição `CHECK` rejeita); `analisarProcesso expõe processo.sistema` e, para processo do TRF6 com DataJud defasado, o aviso passa a dizer `confira no eproc`.
- [ ] **Passo 2: rodar e ver falhar.**
- [ ] **Passo 3: migração** `059_tribunais_url_consulta.sql`: `ALTER TABLE tribunais_sistemas ADD COLUMN url_consulta text CHECK (url_consulta IS NULL OR url_consulta ~ '^https://[a-z0-9.-]+\.jus\.br(/|$)')`; depois `UPDATE tribunais_sistemas SET url_consulta = 'https://portal.trf6.jus.br/consulta-eproc/', conferido_em = '2026-12-14' WHERE sigla = 'trf6'` com comentário citando a fonte (página oficial do TRF6, conferida em 14/12/2026). Nenhum outro tribunal recebe URL.
- [ ] **Passo 4: implementar** `sistemaDoProcesso` e ligar em `analise.js` (campo `processo.sistema`); no aviso de defasagem, trocar `no sistema do tribunal` por `no <nome>` quando houver sistema.
- [ ] **Passo 5: rodar tudo:** `cd api && npm test`.
- [ ] **Passo 6: commit** `processos: sistema pelo mapa do Rito e url de consulta do TRF6`.

---

### Tarefa 4: Painel (selo, botão e tipos)

**Arquivos:**
- Modificar: `painel/src/pages/ProcessoAberto.tsx`, `painel/src/lib/api-analise.ts` (tipos de `processo.sistema` e `situacao.datajud`)

**Interfaces:**
- Consome: `an.processo.sistema` e `an.situacao.datajud` (Tarefas 2 e 3).

- [ ] **Passo 1: tipos** em `api-analise.ts` para os dois campos novos (anuláveis).
- [ ] **Passo 2: selo** discreto com `sistema.nome` junto dos selos do cabeçalho do processo (tribunal, grau, fase), no mesmo estilo; `title` com `sistema.observacao` quando houver; nada quando `sistema` for `null`.
- [ ] **Passo 3: botão "Abrir no eproc"** ao lado de "Atualizar DataJud", só quando `sistema.codigo === 'eproc'` **e** `sistema.url_consulta`. Ao clicar: `navigator.clipboard.writeText(numero_cnj)` dentro de `try/catch` (falha de cópia não impede a abertura) e `window.open(sistema.url_consulta, '_blank', 'noopener,noreferrer')`; avisar com o mecanismo de aviso que a tela já usa: "Número copiado. Cole na consulta do eproc."
- [ ] **Passo 4: verificação:** `cd painel && npm run build` sem erro. Conferir o aviso de defasagem no cartão de alertas existente (ele já mostra `an.alertas`).
- [ ] **Passo 5: commit** `painel: selo do sistema e botão Abrir no eproc`.

---

### Verificação final (depois da Tarefa 4)

- [ ] `cd api && npm test` e `cd painel && npm run build` sem falhas.
- [ ] Relatar os hashes dos quatro commits e dizer se algum ponto do desenho precisou de decisão nova. **Sem push.**
