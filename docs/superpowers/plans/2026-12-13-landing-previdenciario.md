# Landing page da Larissa: plano de implementação

> **Para quem for executar:** use superpowers:executing-plans (ou subagent-driven-development) e siga as tarefas na ordem. Os passos usam caixas de seleção (`- [ ]`).

**Objetivo:** transformar a landing do Rito numa página de advocacia previdenciária da Larissa, em que a ação principal é chamar no WhatsApp, publicada em `larissaresendeadv.com`.

**Arquitetura:** adaptar os arquivos de `landing/` (HTML, CSS e JS simples, sem build) com o texto aprovado. A página lê textos e fotos do painel pela rota pública e envia o formulário para `POST /api/publico/contato/:contaId`. O Caddy passa a servir a pasta `landing/` na raiz do domínio.

**Stack:** HTML/CSS/JS estático, Node `node:test` (testes de texto), Caddy, DNS na Hostinger.

**Desenho:** `docs/superpowers/specs/2026-12-13-landing-previdenciario-design.md` (aprovado pelo Vinicius em 13/12/2026).

## Restrições globais

- WhatsApp divulgado: `5535984147294` (exibido como +55 35 98414-7294). No `wa.me` só dígitos, 13 no total.
- Nome do escritório: `Larissa Resende advocacia`. E-mail: `larissaresende.advogada@gmail.com`. OAB: `181929/MG e 127852/PR`.
- Atendimento só online, de 9h às 18h. Cidade só se a página exigir: Telêmaco Borba/PR.
- Sete áreas, nesta ordem: Aposentadorias, Benefícios por incapacidade, Revisões, BPC/LOAS, Auxílio-acidente, Pensão por morte, Salário-maternidade.
- Texto de apresentação: o aprovado no desenho, palavra por palavra (com "com dedicação" no segundo parágrafo e a frase da família como quarto parágrafo). Qualquer mudança nele só com aprovação do Vinicius.
- Citação em destaque: "Cresci ouvindo sobre a burocracia que tantas pessoas enfrentam para conseguir um benefício."
- Formação: "Direito, PUC Minas". Especialização: "Pós-graduação em Direito Previdenciário e Prática Previdenciária (Legale Educacional) e em Direito Processual Civil (FAVENI)".
- OAB (Provimento 205/2021): sem preço, sem promessa de resultado, sem tom de captação, sem "garantimos", "grátis" ou "consulta gratuita".
- Sem rastreamento, pixel ou cookie de análise.
- Nada de segredo, IP do servidor, senha ou dado de cliente no repositório.
- **Não dar `git push` sem o Vinicius pedir.** Só commit na branch `auditoria-seguranca`.

## Foco da revisão

Entradas e situações que o desenho implica mas nenhuma tarefa testa por si só, da mais provável para a menos:

1. **Visitante sem JavaScript:** os links de WhatsApp escritos no HTML (`wa.me/...`) devem ter o número certo, e não o `5500000000000` do modelo. Teste na Tarefa 1.
2. **Texto do painel sobrescreve o aprovado:** se Configurações › Site tiver algum campo preenchido com valor de exemplo, ele vence o HTML. Conferir `GET /api/site` na Tarefa 2.
3. **Formulário atrás do proxy:** sem `TRUST_PROXY`, todos os visitantes compartilham um IP e o limite de 5 envios por hora trava o site. Conferir na Tarefa 3.
4. **Celular pequeno (360 px):** sete áreas, faixa de palavras e título longo não podem estourar a tela. Conferência manual na Tarefa 2.
5. **Foto de outra pessoa:** o retrato do modelo não pode aparecer como se fosse da advogada. Teste na Tarefa 1.

---

### Tarefa 1: conteúdo da landing, com teste primeiro

**Arquivos:**
- Criar: `api/testes/landing-previdenciario.test.js`
- Modificar: `landing/index.html`, `landing/config.js`, `landing/privacidade.html` (só se faltar algo)
- Criar: `landing/fotos/foto-5.webp` (retrato da Larissa, 539×713, já convertido; vem junto com este plano)
- Modificar: `landing/CREDITOS.md` (dizer que `foto-5.webp` é a própria Larissa, não banco de imagens)

**Interfaces:**
- Consome: `landing/index.html`, `landing/config.js`, `landing/privacidade.html`, `landing/fotos/`.
- Produz: página pronta para pré-visualizar em `/landing/?conta=<id>`; `config.js` com os dados reais e `contaId: null` até a Tarefa 3.

- [ ] **Passo 1: escrever o teste que falha.** Em `api/testes/landing-previdenciario.test.js`, com `node:test` e `node:assert/strict`, leia `../../landing/index.html`, `config.js` e `privacidade.html` como texto (sem servidor, sem banco). Testes e asserções:
  - `landing: config.js traz os dados reais` — `whatsapp: '5535984147294'`, `escritorio: 'Larissa Resende advocacia'`, `email: 'larissaresende.advogada@gmail.com'`, `oab` com `181929` e `127852`, e nenhum de `Seu Escritório`, `Sua Cidade`, `5500000000000`, `seuescritorio`.
  - `landing: nenhum resto do modelo no HTML` — `index.html` e `privacidade.html` não contêm `Seu Escritório`, `Sua Cidade`, `5500000000000`, `seuescritorio.adv.br`, `Dr. Nome Sobrenome`, `OAB/UF 000`, nem `previa.jpg`.
  - `landing: links de WhatsApp sem JavaScript` — todo `href` que começa com `https://wa.me/` usa exatamente `5535984147294`, e há pelo menos 2 (topo e contato).
  - `landing: as sete áreas, nesta ordem` — os `<h3>` dos cartões de área aparecem na ordem das restrições; a faixa de palavras e o `<select name="area">` têm as mesmas sete mais "Outro assunto"; não existem `Família`, `Trabalhista`, `Contratos` nem `Consumidor` como área.
  - `landing: texto de apresentação aprovado` — contém `com dedicação`, `esposa e mãe`, `Cresci ouvindo sobre a burocracia`, `PUC Minas`, `Legale Educacional`, `FAVENI`; **não** contém `da melhor forma possível`.
  - `landing: sem linguagem proibida pela OAB` — regex `/garant|prometemos|grátis|gratuit|sem custo|preço|taxa de sucesso|vitória|ganhamos/i` não casa com o texto visível; `Provimento 205/2021` aparece no rodapé; atendimento "online" e "9h às 18h" presentes.
  - `landing: retrato é o da Larissa` — `fotos/foto-5.webp` existe, tem entre 10 KB e 300 KB e o `<img data-foto="foto-5">` tem `width="539" height="713"`.
  - `landing: title e description` — `<title>` contém `Larissa Resende advocacia` e `Previdenciário`; `<meta name="description">` entre 70 e 170 caracteres; existe `<link rel="canonical" href="https://larissaresendeadv.com/">`.
- [ ] **Passo 2: rodar e ver falhar.** `cd api && node --test --test-concurrency=1 testes/landing-previdenciario.test.js` deve falhar em quase todos os testes.
- [ ] **Passo 3: implementar o conteúdo.**
  - `config.js`: valores das restrições globais; `apiUrl: 'https://painel.larissaresendeadv.com'`; `contaId: null` por enquanto.
  - `index.html`: `<title>`, descrição, canonical; topo com chamada para WhatsApp como botão principal (mensagem pronta do tipo "Olá, vi o site e gostaria de conversar sobre meu caso do INSS") e título/frase de previdenciário; três fatos do topo (OAB, atendimento online, horário); os sete cartões de área (os quatro cartões do modelo viram as quatro primeiras áreas e as três últimas entram em cartões menores ou numa lista, mantendo o estilo); faixa de palavras com as sete áreas; seção "Quem cuida" com o texto aprovado, a citação, formação e especialização; três passos do "Como funciona" adaptados ao atendimento online (sem prazos nem resultado); dúvidas frequentes (como funciona o atendimento online, que documentos reunir para a primeira conversa, horário, se o atendimento é só online); contato com WhatsApp em destaque, e-mail e horário, sem endereço de escritório; opções do `<select>` de área; rodapé com OAB e Provimento 205/2021.
  - Todo texto novo que não seja o da Larissa deve ser curto, informativo e marcado em `docs/` ou no commit como rascunho para revisão dela.
  - Copiar `foto-5.webp` para `landing/fotos/` e ajustar `width`/`height` do retrato.
- [ ] **Passo 4: rodar o teste e ver passar.** Mesmo comando do passo 2: todos verdes.
- [ ] **Passo 5: rodar tudo.** `cd api && npm test` (esperado: o total anterior mais os novos, 0 falhas) e `cd painel && npm run build` (sem erro).
- [ ] **Passo 6: commit** na `auditoria-seguranca`, sem push: `git add landing api/testes/landing-previdenciario.test.js && git commit -m "landing: previdenciário da Larissa"`.

---

### Tarefa 2: pré-visualização e revisão da Larissa

**Arquivos:** nenhum novo; ajustes de texto em `landing/index.html` se a Larissa pedir.

**Interfaces:**
- Consome: commit da Tarefa 1, já enviado ao GitHub pelo Vinicius.
- Produz: aprovação da Larissa para a página; `contaId` do escritório dela anotado.

- [ ] **Passo 1: o Vinicius dá o push** (`git push origin auditoria-seguranca`) e atualiza o servidor: `cd /opt/rito/app && sudo -u rito git pull --ff-only`. Não precisa reiniciar nem recompilar, porque a landing é estática.
- [ ] **Passo 2: descobrir o `contaId`.** Em `https://painel.larissaresendeadv.com`, logado, abrir `/api/eu` no navegador e anotar `conta.id`. Não é segredo.
- [ ] **Passo 3: conferir o painel.** Em Configurações › Site, nenhum campo de texto deve conter valor de exemplo (foco da revisão 2). Pelo navegador logado, `/api/site` deve devolver `dados` vazio ou com os mesmos textos aprovados.
- [ ] **Passo 4: abrir a pré-visualização** em `https://painel.larissaresendeadv.com/landing/?conta=<id>` no computador e no celular (largura 360 px, foco da revisão 4): sem texto cortado, botão de WhatsApp visível sem rolar, faixa de palavras sem estourar.
- [ ] **Passo 5: testar o botão de WhatsApp** no celular: deve abrir a conversa com o número `+55 35 98414-7294` e a mensagem pronta. Não enviar.
- [ ] **Passo 6: a Larissa lê a página inteira** e aprova ou pede ajustes. Cada ajuste: editar, rodar `node --test testes/landing-previdenciario.test.js`, novo commit e nova rodada de push e pull. Só avançar com a aprovação dela.

---

### Tarefa 3: publicar em `larissaresendeadv.com`

**Arquivos (no servidor, não no repositório):** `/etc/caddy/Caddyfile`, `/opt/rito/app/api/.env`. No repositório: `landing/config.js` (`contaId`).

**Interfaces:**
- Consome: página aprovada; `contaId` da Tarefa 2.
- Produz: site no ar em HTTPS, formulário gravando leads no Radar.

- [ ] **Passo 1: `contaId` no `config.js`.** Trocar `contaId: null` pelo número, rodar `node --test testes/landing-previdenciario.test.js`, commit, push pelo Vinicius e `git pull` no servidor.
- [ ] **Passo 2: DNS na Hostinger** (hPanel › Domínios › larissaresendeadv.com › DNS): registro `A` com nome `@` e registro `A` com nome `www`, ambos apontando para o IP do VPS (o mesmo do `painel`). Conferir que o `painel` continua igual. Aguardar a propagação (minutos a algumas horas).
- [ ] **Passo 3: Caddy.** No `/etc/caddy/Caddyfile`, acrescentar sem mexer no bloco do `painel`:
  ```caddy
  www.larissaresendeadv.com {
  	redir https://larissaresendeadv.com{uri} permanent
  }

  larissaresendeadv.com {
  	encode zstd gzip
  	header {
  		Strict-Transport-Security "max-age=31536000"
  		X-Frame-Options "DENY"
  		Referrer-Policy "strict-origin-when-cross-origin"
  		-Server
  	}
  	root * /opt/rito/app/landing
  	file_server
  }
  ```
  Validar com `sudo caddy validate --config /etc/caddy/Caddyfile` e só então `sudo systemctl reload caddy`.
- [ ] **Passo 4: `.env` da API.** Conferir `TRUST_PROXY` com `sudo grep '^TRUST_PROXY' /opt/rito/app/api/.env` (esperado `1`; foco da revisão 3). Definir `CORS_ORIGENS=https://larissaresendeadv.com` (acrescentar, se já houver valor, separando por vírgula). Reiniciar: `sudo systemctl restart rito`.
- [ ] **Passo 5: verificar.** `curl -I https://larissaresendeadv.com` devolve 200 e o certificado é válido; `curl -I https://www.larissaresendeadv.com` redireciona (301) para a raiz; o painel em `painel.` continua abrindo e a API responde 401 em `/api/eu` sem login.
- [ ] **Passo 6: teste ponta a ponta com dado fictício.** Na página publicada, enviar o formulário com um nome inventado e sem consentimento (esperado: recusado); depois com consentimento (esperado: mensagem de sucesso); no painel, o contato aparece em Atendimento › Contatos/Radar com a data do consentimento. Apagar ou arquivar o contato de teste. Mandar 6 envios seguidos e conferir que o sexto responde 429 (limite funcionando por visitante, não para todos).
- [ ] **Passo 7: conferência final.** WhatsApp abre com o número certo no celular; a página de privacidade abre; o link "Modelo do Rito" e os créditos de foto estão no rodapé; nada de erro no console do navegador.

---

## Revisão contra o desenho

- Ação principal WhatsApp: Tarefa 1 (botões e teste dos links) e Tarefa 2 (teste no celular).
- Sete áreas, texto aprovado, citação, formação: Tarefa 1 (testes de texto).
- Regras da OAB: Tarefa 1 (teste de linguagem proibida) e Tarefa 2 (leitura da Larissa).
- Domínio na raiz, painel no subdomínio, DNS, Caddy, CORS e `TRUST_PROXY`: Tarefa 3.
- Foto: a atual é usada por enquanto; para trocar depois, basta enviar outra em Configurações › Site (espaço "Retrato do advogado"), sem novo deploy.
