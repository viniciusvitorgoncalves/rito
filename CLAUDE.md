# Regras do projeto Rito

## Segurança e isolamento entre escritórios

**Nunca enfraquecer o RLS nem o isolamento entre escritórios.** Toda tabela de dados usa `conta_id` e uma política de Row Level Security que filtra pelo `app.conta_id` da conexão. Consultas de dados só rodam dentro de `comConta()` (`api/src/db.js`). O banco é a última barreira, mas toda consulta de dados deve passar por `comConta()`.

Regras concretas:
- Não alterar políticas RLS em migrações sem revisar todas as tabelas afetadas e confirmar que o isolamento continua.
- O papel da aplicação (`DB_PAPEL`) não pode ser superusuário nem ter `BYPASSRLS` — `conferirPapelDaAplicacao()` verifica isso automaticamente na subida. Evitar que o papel seja dono das tabelas é orientação adicional, não verificada em código.
- O RLS é "fail-closed" (migração 046): sem `app.ve_todos = 'on'` explícito, nenhum processo é visível. Não inverter esse padrão.
- Não usar `PERMITIR_PAPEL_SEM_RLS=1` em produção.

## Testes

- Toda mudança de comportamento precisa de teste em `api/testes/`.
- Rodar `npm test` dentro de `api/` antes de concluir qualquer tarefa na API.
- Nunca usar dado real nos testes (CPF, CNPJ, e-mail, nome real, número de processo real). Os helpers em `api/scripts/` geram dados fictícios; use-os.
- Os testes usam PGlite em memória — não dependem de banco externo.

## Comandos

- **API:** `npm ci` e `npm test` dentro de `api/`.
- **Painel:** `npm ci` e `npm run build` dentro de `painel/`.
- **Banco local:** `npm run banco-local` na raiz.

## Segurança do dia a dia

- Não desligar autenticação, CSRF, limite de tentativas nem cabeçalhos de segurança para fazer um teste passar.
- Todo SQL deve ser parametrizado — nunca interpolar valores diretamente na query.

## Dependências

- Não aprovar scripts de instalação (`--ignore-scripts` é o padrão seguro).
- Não adicionar pacotes sem avisar e justificar primeiro.

## Fluxo

- Um assunto por commit; mensagens de commit em português.
- Nunca executar `git push` sem que o usuário peça explicitamente.

## Comunicação

Todas as mensagens ao usuário (logs, erros, respostas da API, alertas no painel) em **português**.

## Segredos e ambiente

- Nunca commitar `.env` nem qualquer arquivo com segredos (chaves de API, senhas, tokens).
- O `.env.example` documenta as variáveis sem valores reais — mantenha-o atualizado quando uma variável nova for adicionada.
- Chaves geradas em runtime (segredos de sessão, tokens internos) ficam no banco ou em variável de ambiente, nunca hardcoded.
