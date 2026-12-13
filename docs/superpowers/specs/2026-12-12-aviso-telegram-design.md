# Aviso por Telegram — design (fork do Rito)

Data: 2026-12-12 · Status: aguardando aprovação do Vinicius

## Intenção e motivo
A Larissa (única usuária hoje, advogada previdenciária) precisa ser avisada rápido de intimações e movimentações novas, sem depender de lembrar de abrir o painel. O Rito já verifica o DJEN a cada 6 h e emite eventos internos; falta um canal que chegue ao celular dela.

## Objetivos
- Mensagem no Telegram quando chegar `intimacao.nova` ou `processo.movimentacao_nova`.
- A mensagem leva **só a contagem** e o link do painel. Exemplo: "Rito: 2 intimações novas. Abra o painel: <RITO_URL_PUBLICA>".
- Configuração pelo painel (Configurações), só para o responsável/dono: colar o token do bot e o chat de destino; botão "enviar teste"; histórico de entregas.
- Entrega pela fila que já existe (`webhook_entregas`) com as mesmas tentativas (1 min, 5 min, 30 min, 2 h, 12 h).
- Uma mensagem por rodada e por tipo de evento, somando as contagens (sem uma mensagem por item).

## Não objetivos (v1)
- Texto da publicação, número do processo, nome de cliente ou tribunal na mensagem.
- E-mail, WhatsApp ou resposta do bot.
- Um chat por usuário da equipe (v1: um destino por conta).
- Lembretes de prazo do Radar (possível extensão futura).

## Anti-objetivos (seria falha mesmo funcionando)
- Qualquer dado de cliente ou de processo passando pelo Telegram.
- A checagem do DJEN travar ou atrasar porque o Telegram está fora do ar.
- Token do bot em texto claro no banco, em log, em resposta da API ou em backup.

## Restrições
- Token cifrado com `segredos.js` (novo contexto em `CONTEXTO`), mascarado ao listar (`mascarar`).
- O destino do envio é fixo: `https://api.telegram.org/bot<token>/sendMessage`. A URL não vem do usuário, o que elimina o risco de SSRF.
- Envio HTTP com a conexão do banco já liberada (mesmo padrão de `rodadaWebhooks`) e prazo total de 15 s.
- Acesso por conta (RLS, `comConta`); só o responsável configura.
- Sem dependência nova (usar `node:https`).
- Testes conforme o `CLAUDE.md`. Nenhum `git push` sem pedido explícito do Vinicius.

## Abordagens consideradas
- **A. Novo canal dentro do Rito, na fila dos webhooks (escolhida).** Menor superfície, tudo configurável pelo painel e dentro do backup. Custo: migração, envio, tela e testes.
- **B. Webhook existente mais um tradutor externo.** Sem código no Rito, mas cria uma peça a mais para manter e proteger, e o token fica fora do esquema de segredos. Descartada.
- Descartado: e-mail (exige SMTP e DNS do domínio, falha mais fácil).

## Decisões já tomadas pelo Vinicius
- Abordagem A.
- Mensagem só com contagem.

## Fica a cargo de quem implementar
- Formato do dado: coluna `tipo` em `webhooks` ou tabela própria para o canal Telegram (escolher o que mexer menos no código existente, e justificar).
- Onde fica a tela (aba nova ou dentro de "Webhooks").
- Como agrupar as contagens por rodada.
- Como obter e validar o chat de destino (sugestão: a Larissa manda uma mensagem ao bot e o painel orienta; o botão "teste" confirma).

## Verificação
- Testes: evento gera item na fila; mensagem sem número, tribunal ou nome; retry e desistência; token nunca aparece em resposta, log ou erro; só o responsável configura; falha do Telegram não afeta `consultarOab` nem o monitor.
- Teste manual na VPS com o bot real, e checar que o consumo de CPU e memória não muda.
