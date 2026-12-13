# Aviso por Telegram — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A Larissa recebe no Telegram uma mensagem só com a contagem (e o link do painel) quando chegam intimações ou movimentações novas.

**Architecture:** O canal Telegram é uma linha em `webhooks` com `tipo = 'telegram'` (token cifrado em `segredo_cifrado`, chat em `destino`). Reusa a fila `webhook_entregas`, as tentativas e o envio HTTP seguro (`postar`). Na rodada de envio, as entregas Telegram do mesmo canal e evento viram uma só mensagem.

**Tech Stack:** Node 24 sem dependências novas, PostgreSQL (testes em PGlite), React/TypeScript no painel.

**Spec:** `docs/superpowers/specs/2026-12-12-aviso-telegram-design.md` (copiar para o repo antes de começar).

## Global Constraints

- A mensagem tem **só a contagem** e o link: nunca número de processo, tribunal, cliente ou texto de publicação.
- Token cifrado com `segredos.js` (novo `CONTEXTO.telegram`); nunca aparece em resposta da API, coluna `erro`, log ou backup em texto claro.
- Destino fixo `https://api.telegram.org/bot<token>/sendMessage`; a URL nunca vem do usuário.
- Envio com a conexão do banco já liberada e prazo total de 15 s (reusar `postar`).
- Só `u.papel === 'dono'` configura. Isolamento por conta (RLS já existente em `webhooks`).
- Sem dependência nova. Testes conforme o `CLAUDE.md`. **Nenhum `git push` sem pedido explícito do Vinicius.**
- Comandos: testes da API `cd api && npm test`; painel `cd painel && npm run build`.

## Review Focus

- Primeira sincronização com dezenas de movimentações pendentes: sai **uma** mensagem por canal e evento, não uma por item.
- Telegram fora do ar, HTTP 401 (token revogado) ou 429: a entrega vira `pendente` com nova tentativa ou `erro`, sem afetar outros canais nem o monitor.
- O token nunca aparece em: `GET /api/webhooks`, coluna `erro`, listagem de entregas, `console.error`.
- Webhooks comuns existentes continuam iguais (suíte atual passa; `tipo` padrão `'webhook'`).
- Chat de destino ou token em formato inválido é recusado com 400, sem gravar nada.

---

### Task 1: Migração `tipo` e `destino` em webhooks

**Files:**
- Create: `api/migracoes/058_webhook_telegram.sql`
- Test: `api/testes/aviso-telegram.test.js` (novo; copie o `before`/`after` e o helper `req` de `api/testes/conexoes.test.js`)

**Interfaces:**
- Produces: colunas `webhooks.tipo text NOT NULL DEFAULT 'webhook' CHECK (tipo IN ('webhook','telegram'))` e `webhooks.destino text` (chat do Telegram, nulo nos webhooks comuns).

- [ ] **Step 1: Write the failing test** `migração 058: tipo padrão webhook e CHECK recusa valor desconhecido` — cria conta, insere um webhook por SQL sem `tipo`, afirma `tipo === 'webhook'`; insere `tipo = 'sms'` e afirma que o banco recusa.
- [ ] **Step 2: Run:** `cd api && node --test --test-concurrency=1 testes/aviso-telegram.test.js` — Expected: FAIL (coluna não existe).
- [ ] **Step 3: Write `058_webhook_telegram.sql`** com `ALTER TABLE webhooks ADD COLUMN tipo ...` e `ADD COLUMN destino text`, seguindo o estilo das migrações anteriores (sem mexer nas políticas RLS).
- [ ] **Step 4: Run** o mesmo teste — Expected: PASS.
- [ ] **Step 5: Commit** `git add api/migracoes/058_webhook_telegram.sql api/testes/aviso-telegram.test.js && git commit -m "migração: tipo e destino em webhooks"`

### Task 2: Módulo puro `telegram.js`

**Files:**
- Create: `api/src/telegram.js`
- Modify: `api/src/segredos.js` (adicionar `telegram: (contaId) => \`telegram:conta:${contaId}\`` em `CONTEXTO`)
- Test: `api/testes/aviso-telegram.test.js`

**Interfaces:**
- Produces (todas em `telegram.js`, sem I/O):
  - `tokenValido(t: string): boolean` — regex `^\d{6,12}:[A-Za-z0-9_-]{30,50}$`
  - `chatValido(c: string): boolean` — regex `^-?\d{5,20}$`
  - `mensagemTelegram(evento: string, itens: object[], urlPublica?: string): string`
  - `corpoEnvio(chatId: string, texto: string): string` — JSON `{ chat_id, text, disable_web_page_preview: true }`
  - `urlEnvio(token: string): string` — `${process.env.TELEGRAM_API_BASE || 'https://api.telegram.org'}/bot${token}/sendMessage`; a variável só vale com `WEBHOOK_PERMITIR_LOCAL === '1'` (modo de teste)
  - `limparErro(erro: string | null, token: string): string | null` — troca o token por `***`

- [ ] **Step 1: Write failing tests** (unitários, sem banco): `tokenValido` aceita `123456789:AAH...` de 35 caracteres e recusa `abc`; `chatValido('-1001234567890')` verdadeiro e `'abc'` falso; `mensagemTelegram('intimacao.nova', [{ intimacoes: [{}, {}] }], 'https://p.test')` é exatamente `Rito: 2 intimações novas. Abra o painel: https://p.test`; com 1 item, `Rito: 1 intimação nova. ...`; `mensagemTelegram('processo.movimentacao_nova', [{ novas: 2 }, { novas: 3 }], 'https://p.test')` é `Rito: 5 movimentações novas em processos acompanhados. Abra o painel: https://p.test`; `'teste'` é `Rito: teste do aviso por Telegram. Se você recebeu esta mensagem, está funcionando.`; sem `urlPublica` a frase "Abra o painel" não aparece; o texto nunca contém dígitos de número CNJ mesmo que o item traga `numero_cnj`; `limparErro('falhou bot123:AAA', '123:AAA')` não contém o token.
- [ ] **Step 2: Run** o arquivo de teste — Expected: FAIL (módulo não existe).
- [ ] **Step 3: Implement** as funções acima em `api/src/telegram.js`.
- [ ] **Step 4: Run** — Expected: PASS.
- [ ] **Step 5: Commit** `git add api/src/telegram.js api/src/segredos.js api/testes/aviso-telegram.test.js && git commit -m "telegram: validações e texto da mensagem"`

### Task 3: Rotas de configuração do canal

**Files:**
- Modify: `api/src/webhooks.js` (`apresentar`, `rotasWebhooks`, `entregar` para o botão testar)
- Test: `api/testes/aviso-telegram.test.js`

**Interfaces:**
- Consumes: `tokenValido`, `chatValido`, `mensagemTelegram`, `corpoEnvio`, `urlEnvio`, `limparErro`, `CONTEXTO.telegram`; `postar` (já existe, mesmo arquivo).
- Produces:
  - `POST /api/webhooks` aceita `{ tipo: 'telegram', token, chat_id, eventos }` (eventos só `intimacao.nova` e/ou `processo.movimentacao_nova`); grava `url = 'https://api.telegram.org'`, `destino = chat_id`, `segredo_cifrado = cifrar(token, CONTEXTO.telegram(u.conta_id))`; responde 201 `{ webhook }` **sem** o token.
  - `apresentar(w)` passa a incluir `tipo` e `destino`; nunca o token.
  - `PATCH /api/webhooks/:id` em canal Telegram aceita `chat_id`, `token` (rotação), `eventos`, `ativo`; ignora `url`.
  - `POST /api/webhooks/:id/testar` em canal Telegram envia a mensagem do evento `teste`.
  - Webhook comum: comportamento inalterado.

- [ ] **Step 1: Write failing tests** com um servidor HTTP falso de Telegram (`TELEGRAM_API_BASE=http://127.0.0.1:<porta>`, `WEBHOOK_PERMITIR_LOCAL=1`, `WEBHOOK_PERMITIR_HTTP=1`): (a) dono cria canal Telegram → 201, `JSON.stringify(resposta)` não contém o token; (b) advogado não-dono → 403; (c) token inválido, chat inválido e evento `cliente.novo_processo` → 400 e nada gravado; (d) `GET /api/webhooks` lista o canal com `tipo: 'telegram'` e sem token; (e) `POST .../testar` faz o servidor falso receber `POST /bot<token>/sendMessage` com `chat_id` e o texto de `teste`, e a entrega fica `entregue`; (f) servidor falso respondendo 401: entrega `pendente`/`erro` e a coluna `erro` não contém o token; (g) o segredo guardado no banco não contém o token em texto claro.
- [ ] **Step 2: Run** — Expected: FAIL.
- [ ] **Step 3: Implement** as rotas e o ramo Telegram de `entregar` em `api/src/webhooks.js`. Uma linha: no ramo Telegram de `entregar`, o corpo vem de `corpoEnvio` e o envio de `postar(urlEnvio(token), corpo, {})`, com `limparErro` em `r.erro` antes de `registrarEntrega`.
- [ ] **Step 4: Run** — Expected: PASS; depois `cd api && npm test` completo — Expected: tudo passa (webhooks comuns intactos).
- [ ] **Step 5: Commit** `git add api/src/webhooks.js api/testes/aviso-telegram.test.js && git commit -m "webhooks: canal Telegram (config, teste)"`

### Task 4: Entrega agrupada na rodada

**Files:**
- Modify: `api/src/webhooks.js` (`rodadaWebhooks`)
- Test: `api/testes/aviso-telegram.test.js`

**Interfaces:**
- Consumes: Task 3 (colunas `tipo`, `destino`; funções de `telegram.js`).
- Produces: `rodadaWebhooks` seleciona também `w.tipo, w.destino` e, para `tipo = 'telegram'`, agrupa as entregas do lote por `(webhook_id, evento)`, envia **uma** mensagem por grupo (`mensagemTelegram(evento, grupo.map(e => e.dados), process.env.RITO_URL_PUBLICA)`) e aplica o mesmo resultado a cada linha do grupo com `registrarEntrega`.

- [ ] **Step 1: Write failing tests:** (a) com `RITO_URL_PUBLICA=https://painel.test`, inserir 30 entregas `processo.movimentacao_nova` (`dados.novas = 1` cada) para um canal Telegram e chamar `rodadaWebhooks()` → o servidor falso recebe **1** requisição com `30 movimentações novas`, as 30 ficam `entregue`; (b) uma entrega `intimacao.nova` e uma `processo.movimentacao_nova` do mesmo canal → 2 mensagens; (c) servidor falso responde 500 → as entregas ficam `pendente` com `tentativas = 1` e `proxima_tentativa` no futuro, e `falhas_seguidas` aumenta; (d) o corpo recebido pelo servidor falso não contém `numero_cnj` nem o texto de nenhuma publicação, mesmo que `dados` os traga; (e) um webhook comum e um canal Telegram na mesma rodada: cada um recebe no seu formato.
- [ ] **Step 2: Run** — Expected: FAIL.
- [ ] **Step 3: Implement** o agrupamento dentro do laço de `rodadaWebhooks`, mantendo a ordem: reservar lote, liberar a conexão, enviar, gravar resultado. Webhook comum segue o caminho atual.
- [ ] **Step 4: Run** `cd api && npm test` — Expected: tudo passa.
- [ ] **Step 5: Commit** `git add api/src/webhooks.js api/testes/aviso-telegram.test.js && git commit -m "webhooks: mensagens do Telegram agrupadas por rodada"`

### Task 5: Painel — aviso por Telegram

**Files:**
- Modify: `painel/src/lib/api-config.ts` (tipo `Webhook` ganha `tipo: 'webhook' | 'telegram'` e `destino: string | null`; `webhooksApi.criar` aceita `{ tipo: 'telegram', token, chat_id, eventos }`; `atualizar` aceita `chat_id` e `token`)
- Modify: `painel/src/pages/Configuracoes.tsx` (`AbaWebhooks`: seção "Aviso por Telegram" acima da lista, com formulário de token e chat, eventos marcáveis (`intimacao.nova`, `processo.movimentacao_nova`), botão "Enviar teste", liga/desliga e histórico; a lista comum passa a mostrar só `tipo === 'webhook'`)

**Interfaces:**
- Consumes: rotas da Task 3.

- [ ] **Step 1: Escrever os tipos e as chamadas** em `api-config.ts`.
- [ ] **Step 2: Implementar a seção** em `AbaWebhooks`, no estilo dos formulários existentes. Texto de ajuda fixo: "Crie um bot falando com @BotFather, mande uma mensagem para ele e use o ID do seu chat. A mensagem leva só a contagem, nunca dados de clientes." O token é campo de senha e nunca volta preenchido.
- [ ] **Step 3: Run** `cd painel && npm run build` — Expected: sem erros de tipo e build concluído.
- [ ] **Step 4: Commit** `git add painel/src && git commit -m "painel: aviso por Telegram"`

### Task 6: Documentação e verificação na VPS

**Files:**
- Modify: `api/README.md` (seção Webhooks: canal Telegram, eventos permitidos, mensagem só com contagem)

- [ ] **Step 1: Atualizar o README** e rodar `cd api && npm test` e `cd painel && npm run build` — Expected: tudo passa.
- [ ] **Step 2: Commit** `git add api/README.md && git commit -m "docs: aviso por Telegram"`
- [ ] **Step 3: Implantar (somente depois de o Vinicius pedir o push):** no servidor `sudo -u rito bash -c 'cd /opt/rito/app && git pull && cd api && npm ci --ignore-scripts && cd ../painel && npm ci --ignore-scripts && npm run build'`, depois `sudo systemctl restart rito` (a migração 058 roda ao subir) e `sudo journalctl -u rito -n 30`.
- [ ] **Step 4: Teste real:** criar o bot com o `@BotFather`, colar token e chat em Configurações → Webhooks → Telegram, clicar "Enviar teste" e confirmar a mensagem no celular; checar que a CPU e a memória da VPS (`htop`) não mudam.
