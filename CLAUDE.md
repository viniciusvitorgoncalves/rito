# Regras do projeto Rito

## Segurança e isolamento entre escritórios

**Nunca enfraquecer o RLS nem o isolamento entre escritórios.** Toda tabela de dados usa `conta_id` e uma política de Row Level Security que filtra pelo `app.conta_id` da conexão. Consultas de dados só rodam dentro de `comConta()` (`api/src/db.js`). Violações silenciosas não existem: o banco nega ou devolve linhas erradas.

Regras concretas:
- Não alterar políticas RLS em migrações sem revisar todas as tabelas afetadas e confirmar que o isolamento continua.
- O papel da aplicação (`DB_PAPEL`) não pode ser superusuário, `BYPASSRLS` nem dono das tabelas — `conferirPapelDaAplicacao()` verifica isso na subida.
- O RLS é "fail-closed" (migração 046): sem `app.ve_todos = 'on'` explícito, nenhum processo é visível. Não inverter esse padrão.
- Não usar `PERMITIR_PAPEL_SEM_RLS=1` em produção.

## Testes

- Toda mudança de comportamento precisa de teste em `api/testes/`.
- Rodar `npm test` dentro de `api/` antes de concluir qualquer tarefa na API.
- Nunca usar dado real nos testes (CPF, CNPJ, e-mail, nome real, número de processo real). Os helpers em `api/scripts/` geram dados fictícios; use-os.
- Os testes usam PGlite em memória — não dependem de banco externo.

## Comunicação

Todas as mensagens ao usuário (logs, erros, respostas da API, alertas no painel) em **português**.

## Segredos e ambiente

- Nunca commitar `.env` nem qualquer arquivo com segredos (chaves de API, senhas, tokens).
- O `.env.example` documenta as variáveis sem valores reais — mantenha-o atualizado quando uma variável nova for adicionada.
- Chaves geradas em runtime (segredos de sessão, tokens internos) ficam no banco ou em variável de ambiente, nunca hardcoded.
