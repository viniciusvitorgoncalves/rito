# Landing page do escritório da Larissa: desenho

Data: 2026-12-13 · Projeto: fork do Rito (`viniciusvitorgoncalves/rito`, branch `auditoria-seguranca`)

## Intenção

Fazer um site de uma página para o escritório de advocacia previdenciária da Larissa, para quem procura advogado
(INSS, aposentadoria, benefícios) chamar no **WhatsApp**. Quem preferir deixa o contato no formulário, que cai como
lead no Radar do Rito.

## Objetivos

- A ação principal da página é **falar no WhatsApp**, e ela aparece no topo, no meio e no fim.
- Textos de previdenciário, claros e sóbrios, escritos por mim e revisados pela Larissa antes de ir ao ar.
- Site em `larissaresendeadv.com` (e `www`). O painel continua em `painel.larissaresendeadv.com`.
- Nome, OAB, cidade, contato e foto dela editáveis no painel (Configurações › Site), sem mexer em código.

## Não objetivos

- Não criar um site do zero com outro visual, blog, área do cliente nem login.
- Não mexer na API além de configuração (`CORS_ORIGENS`).
- Não usar rastreamento, pixel ou cookies de análise.

## Anti-objetivos (seria falha mesmo funcionando)

- Preço, promessa de resultado, "garantimos o benefício", urgência ou tom de captação (Provimento 205/2021 da OAB).
- Dados de cliente, número de processo ou história de caso real na página.
- Foto de banco de imagens com rosto de outra pessoa apresentada como se fosse a advogada.
- Expor o painel ou a API de um jeito novo, ou abrir o formulário sem limite de envios.

## Restrições

- O que o Rito já traz: `landing/` em HTML, CSS e JS simples, sem build. Textos de `data-cfg` vêm do painel; as áreas,
  os passos, as palavras da faixa, o título e a descrição do Google ficam no `index.html`.
- Formulário envia para `POST /api/publico/contato/:contaId`, com consentimento LGPD e limite de 5 envios por hora por IP.
  Em produção atrás do Caddy isso exige `TRUST_PROXY=1` no `.env` da API.
- A landing em outro domínio precisa que o domínio esteja em `CORS_ORIGENS` e que `config.js` aponte `apiUrl` para
  `https://painel.larissaresendeadv.com` e `contaId` para o id do escritório dela (`GET /api/eu`).
- Nada de segredo ou dado real no repositório.

## Abordagens consideradas

- **A. Adaptar o modelo do Rito (escolhida).** Troco as áreas, os passos, as perguntas e os textos de Família/Contratos/
  Consumidor para previdenciário. Mantém o formulário ligado ao Radar e a edição pelo painel. É a mais rápida e a que
  menos risco traz.
- **B. Site novo, desenhado do zero.** Mais liberdade visual, mas perde a ligação pronta com o Radar e a edição pelo
  painel, e leva bem mais trabalho para o mesmo resultado.
- **C. Só preencher Configurações › Site.** Não exige código, mas as áreas e os passos continuam sendo de Família,
  Contratos e Consumidor, o que não serve para ela.

Escolha do Vinicius: ação principal WhatsApp e "faça por conta própria", ou seja, A.

## Decisões

- **Áreas (definidas pela Larissa):** Aposentadorias, Benefícios por incapacidade, Revisões, BPC/LOAS, Auxílio-acidente,
  Pensão por morte e Salário-maternidade. São sete; no modelo, que traz quatro cartões, as três últimas entram como
  cartões menores ou numa lista. Cada área com duas ou três linhas informativas, sem prometer nada.
- **Atendimento:** 100% online, de 9h às 18h. A cidade não aparece em destaque; se a página precisar de uma, usar
  Telêmaco Borba/PR. O rodapé e o contato dizem "atendimento online", sem endereço de escritório.
- **WhatsApp:** botão com mensagem pronta, do tipo "Olá, vi o site e gostaria de conversar sobre meu caso do INSS".
  O número vem do painel (`whatsapp`), no formato DDI + DDD + número.
- **Endereço:** site na raiz do domínio (`larissaresendeadv.com` e `www`), servido pelo Caddy direto da pasta `landing`.
  O painel permanece no subdomínio. DNS: registros A da raiz e do `www` apontando para o IP do VPS.
- **Fotos:** manter as do modelo que têm crédito em `CREDITOS.md`; o retrato em `foto-5` é da própria Larissa.
- **Entrega:** alteração no `landing/` do fork pelo Claude Code, commit na `auditoria-seguranca`; push só quando o
  Vinicius pedir; depois `git pull` no servidor, ajuste do Caddyfile, `CORS_ORIGENS` e `TRUST_PROXY`.
- **Texto no ar:** nada vai para o ar sem a Larissa ler e aprovar.

## O que fica para o construtor

- Redação final dos textos (eu rascunho; marcar tudo como "rascunho para revisão da Larissa").
- Título e descrição do Google com área e cidade.
- Teste do formulário ponta a ponta com um contato fictício, e conferência do limite de envios.
- Teste no celular, que é de onde a maioria dos visitantes vai chegar.

## Dados do escritório

Já definidos:
- WhatsApp divulgado: +55 35 98414-7294 (no painel, `5535984147294`).
- Horário: 9h às 18h. Atendimento: só online.
- Cidade: Telêmaco Borba/PR, só se a página exigir uma.

- Nome do escritório: Larissa Resende advocacia.
- E-mail de contato: larissaresende.advogada@gmail.com.
- OAB: 181929/MG e 127852/PR.
- Formação (campo `formacao`): "Direito, PUC Minas".
- Especialização (campo `especializacao`): "Pós-graduação em Direito Previdenciário e Prática Previdenciária (Legale
  Educacional) e em Direito Processual Civil (FAVENI)". Vem do LinkedIn da Larissa; proposta de texto, a confirmar.

### Texto de apresentação (aprovado pela Larissa, com os ajustes abaixo)

Aos 10 anos de idade, decidi que seguiria a carreira jurídica. Cresci com o direito previdenciário dentro de casa: meu pai
é servidor do INSS desde os 18 anos, e eu ouvia, desde pequena, sobre as dificuldades e a burocracia que tantas pessoas
enfrentam para conseguir um benefício.

Na faculdade, tive certeza de que era esse o meu caminho. Ao me formar, me especializei em Direito Previdenciário para
poder atender, **com dedicação**, as necessidades de quem depende do INSS.

Desde então, atuo exclusivamente nessa área e sigo estudando todos os dias, porque as regras mudam e quem precisa de
orientação merece uma advogada atualizada.

Ajustes aprovados: "da melhor forma possível" virou "com dedicação"; a menção ao pai servidor do INSS fica.
Citação em destaque (campo `citacao`): "Cresci ouvindo sobre a burocracia que tantas pessoas enfrentam para conseguir
um benefício."
Quarto parágrafo, aprovado pelo Vinicius: "Sou também esposa e mãe, e é com esse olhar de família que recebo cada pessoa
que chega até mim."

### Ainda faltam

- Foto melhor da Larissa (a recebida tem 539×713; o modelo pede cerca de 1000×1250). Se não vier outra, usar essa em
  tamanho reduzido.
- Em que registrador está o domínio e quem consegue criar os registros A.
