# Site institucional — Conciliação de Postos

Landing page estática de divulgação do serviço de **conferência de cartões e conciliação bancária para redes de postos de combustíveis**.

Publicado em **https://backupconciliacao.com.br** via GitHub Pages.

## Conteúdo

- `index.html` — home (sem dependências/build)
- `conciliacao-de-cartoes-para-postos/` — página de venda: formulário na primeira tela, preço e
  calculadora (origem `lp_cartoes_postos`). Um formulário só: o `site.js` lê `#form-lead` por id
- `conciliacao-3-way-postos/` e `conciliacao-bancaria-postos/` — páginas de serviço (SEO)
- `guias/` — guias práticos para o financeiro de redes de postos (índice + 1 pasta por guia)
- `operadoras/` — uma página por operadora (índice + 1 pasta por operadora)
- `sobre/` — quem está por trás (Organization + Person em JSON-LD)
- `estilo.css` / `site.js` — estilo e script **compartilhados** por todas as páginas
  (número do WhatsApp, menu mobile, envio do formulário, eventos GA4 `click_whatsapp` /
  `click_email` / `click_cta` / `lead_whatsapp` / `form_erro` / `generate_lead`, todos com o
  parâmetro `origem`)
- `llms.txt` — resumo do site para buscadores de IA
- `llms-full.txt` — texto integral dos guias, operadoras e Sobre (gerado por
  `scripts/gerar_llms_full.py` a partir do HTML; rode de novo ao editar uma dessas páginas)
- `robots.txt` / `sitemap.xml` — indexação (robôs de IA liberados explicitamente)
  - `scripts/atualizar_sitemap.py` põe no `lastmod` a data do último commit que mudou a página fora
    do rodapé. Rode depois do último commit de página (precisa do histórico: `git fetch --unshallow`)
- `9678734e48b55fdac521f9ea5d77ca23.txt` — chave IndexNow (Bing/Copilot); não apagar
- `CNAME` — domínio customizado do GitHub Pages

FAQ: o texto visível de cada `#faq` é **igual** ao JSON-LD `FAQPage` da mesma
página — ao editar um, edite o outro (o Google exige que batam).
Antes de abrir PR, rode:

- `python3 scripts/verificar_paginas.py` — FAQ visível = JSON-LD em todas as páginas, links
  internos, regras dos guias e das operadoras (title/description, JSON-LD, CTA), semelhança
  entre páginas de operadora (máx. 60%), regras da página de venda e `llms-full.txt` atualizado.
  Data atrasada no `sitemap.xml` só gera aviso.
- `NODE_PATH=$(npm root -g) node scripts/testar_paginas.js [pasta-dos-prints]` — Playwright
  em 1366 e 390 px: sem rolagem horizontal, sem erro de console, FAQ = JSON-LD no navegador,
  Origem do formulário, evento `click_cta` e o contato inteiro (envio, campanha, mensagens,
  `?teste=1`, privacidade), com o serviço de formulário interceptado. Requer `npm i -g playwright`.
  - `CHROME_PATH=/caminho/do/chrome` usa um Chrome já instalado. Nesse caso instale só a biblioteca:
    `PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD=1 npm i -g playwright`.
  - `SO_NOVOS=1` roda só os testes de contato, sem percorrer todas as páginas.
  - Nunca rode `npm i` na raiz do site: o `verificar_paginas.py` leria o `node_modules`.
- Todos os dados exibidos são **ilustrativos e fictícios** (LGPD) — nenhuma informação real de cliente.

## Aviso de cookies (LGPD)

O Google Analytics 4 e o Metricool **só carregam depois do aceite** do visitante (Guia de Cookies
da ANPD: cookie de medição não é necessário para o site funcionar).

- Os dois scripts **não ficam no HTML**: entram só pelo `site.js` (bloco "Medição de audiência só
  depois do aceite"). `scripts/verificar_paginas.py` reprova página que traga rastreador direto.
- Primeira visita: faixa no rodapé com **Recusar** e **Aceitar**, com o mesmo destaque. Sem
  escolha ou com recusa, nada de medição carrega e os cookies `_ga` são apagados.
- A escolha fica só no navegador (`localStorage`, chave `bc_cookies`) e é pedida de novo após 1 ano.
- O link **Preferências de cookies**, no rodapé de todas as páginas, reabre o aviso.
- Rastreador novo (pixel, mapa de calor, chat de terceiro): entra pela mesma porta do `site.js`
  e é citado na `/privacidade/`. Nunca direto no `<head>`.
- Efeito na medição: quem recusa não aparece no GA4 nem no Metricool. Os números passam a ser
  um piso, não o total de visitas.

## Formulário de contato e origem

A chave `FORM_SERVICO_ATIVO`, no bloco do formulário em `site.js`, escolhe o caminho do envio:

| Valor | O que acontece no envio |
|---|---|
| `false` (atual) | Abre o WhatsApp da empresa com os dados preenchidos. O serviço de formulário não é chamado. |
| `true` | Envia pelo FormSubmit (e-mail para `contato@`). Aos 3 s sem resposta oferece WhatsApp e e-mail e continua esperando; em erro, ou aos 20 s, avisa a falha com os mesmos botões, sem apagar os dados. |

O WhatsApp com os dados (o envio e os botões do aviso) abre em janela nova. Onde o navegador não abre
janela nova, como em alguns navegadores internos de aplicativo, a própria aba vai para o WhatsApp.

Só troque para `true` depois de provar a entrega: abra o site com **`?teste=1`** no endereço, envie o
formulário e confira a chegada na caixa. `?teste=1` força o caminho do serviço, põe `[TESTE] ` no assunto
(do envio e do e-mail aberto pelo botão "ou envie por e-mail" do aviso) e no começo das mensagens de
WhatsApp e não dispara `generate_lead`, `lead_whatsapp` nem `form_erro`.

De onde veio o contato, sem gravar nada no aparelho:

- **`Pagina`** e **`Campanha`** vão no envio pelo serviço, junto com `Origem`. `Campanha` junta os
  `utm_*` do endereço, na ordem source, medium, campaign, content e term: `google / cpc / busca_jan27`.
- Os `utm_*` acompanham a pessoa pelos links internos. `gclid`, `gbraid`, `wbraid` e `teste`, não.
- **Referência nas mensagens** de WhatsApp e e-mail: terminam com `(ref. <origem> · <utm_campaign>)`.
  No formulário, a origem é `form_…` (caminho do WhatsApp), `reserva_…` (demora ou falha do serviço)
  ou `pos_envio_…` (link depois do recebido).
- O nome da campanha (`utm_campaign`) aparece para o visitante na mensagem do WhatsApp: use nomes
  neutros, como `busca_jan27`.

O que a pessoa digitou nunca fica em `href` nem em `src` e nunca vai ao `dataLayer`: o Google Analytics
registra o endereço completo dos cliques em links de saída.

## Como medir (Search Console + GA4)

Cada CTA tem um `data-origem` que identifica a página e a posição do botão:
`topo_guia_<slug>` / `guia_<slug>` nos guias, `topo_operadora_<slug>` / `operadora_<slug>`
nas operadoras, `sobre`, `cta_home`, `rodape` etc. O `site.js` envia essa origem em todos
os eventos:

| Evento GA4 | Quando dispara |
|---|---|
| `generate_lead` | formulário "Use e pague após 30 dias" recebido pelo serviço (só com `FORM_SERVICO_ATIVO = true`) |
| `lead_whatsapp` | WhatsApp aberto com os dados do formulário (no envio ou pelos botões do aviso) |
| `form_erro` | falha no envio pelo serviço, com `motivo`: `http_<status>`, `recusado`, `rede` ou `tempo_esgotado` |
| `click_whatsapp` | clique em qualquer link de WhatsApp |
| `click_email` | clique em qualquer link de e-mail |
| `click_cta` | clique nos demais botões com `data-origem` (ex.: "Use e pague após 30 dias" do topo) |

Configuração única no GA4 (Administrador):

1. **Exibição de dados › Definições personalizadas › Criar dimensão personalizada**: nome
   `Origem`, escopo **Evento**, parâmetro `origem`. (Só vale para eventos a partir da criação.)
2. **Exibição de dados › Eventos**: marcar `generate_lead` como **evento principal**
   (key event). Enquanto `FORM_SERVICO_ATIVO` for `false`, `lead_whatsapp` também é evento
   principal: é nele que o contato aparece. Opcional: `click_whatsapp` também.

Rotina mensal:

- **GA4 › Explorar › Formato livre**: linhas = `Origem` (e `Caminho da página`), valores =
  `Contagem de eventos`, filtro `Nome do evento` = `generate_lead` (e `lead_whatsapp`). Mostra quantos leads
  cada guia e cada operadora gerou. Repita com `click_whatsapp` e `click_cta`.
- **Search Console › Desempenho › Resultados da pesquisa**: filtro de página contendo
  `/guias/` (depois `/operadoras/`). Veja impressões, cliques e as consultas de cada página;
  consulta com muita impressão e pouco clique pede um title/description melhor.
- **Search Console › Inspeção de URL**: pedir indexação de cada página nova.
- Leads por guia (GA4) ÷ cliques do guia (Search Console) = taxa de conversão do guia.
  É ela que decide qual guia ganha o próximo esforço, não o tráfego.

## Aviso automático aos buscadores (IndexNow)

`.github/workflows/indexnow.yml` roda em cada push no `main` que mude um `index.html`, o `sitemap.xml`
ou um `llms*.txt`. Ele chama `scripts/avisar_indexnow.py`, que:

1. lista as páginas e os `llms*.txt` mudados naquele push, sem o que o `_config.yml` exclui e sem
   caminho que comece com `.` ou `_`;
2. espera até 5 minutos o GitHub Pages publicar; endereço que não responder 200 fica de fora;
3. envia a lista ao IndexNow, que repassa ao Bing e a outros buscadores (o Google não participa).

Não usa segredo: a chave é o arquivo `*.txt` de 32 caracteres da raiz. Se o IndexNow recusar, o
motivo fica no log (aba **Actions**) e nada para. Push que só mude o `sitemap.xml` não envia nada.
Para ver a lista sem enviar: `python3 scripts/avisar_indexnow.py --simular <commit-antes> <commit-depois>`.

## Como editar

1. Abra `index.html` em qualquer editor.
2. **Número do WhatsApp**: edite a constante `WHATSAPP` em `site.js` (formato `55DDDNUMERO`).
3. Branch e pull request; o dono faz o merge → o GitHub Pages republica em ~1 min.

## Deploy

GitHub Pages a partir da branch `main` (raiz). Domínio configurado em Settings → Pages.

## DNS e HTTPS (configuração validada em 17/08/2026)

Zona DNS hospedada no **Registro.br** (servidores `a.sec.dns.br` / `c.sec.dns.br`),
tela "Configurar zona DNS" em **modo avançado**. Registros do site:

| Tipo | Nome | Dados |
|---|---|---|
| A | `backupconciliacao.com.br` | `185.199.108.153` |
| A | `backupconciliacao.com.br` | `185.199.109.153` |
| A | `backupconciliacao.com.br` | `185.199.110.153` |
| A | `backupconciliacao.com.br` | `185.199.111.153` |
| AAAA | `backupconciliacao.com.br` | `2606:50c0:8000::153` … `:8003::153` |
| CNAME | `www.backupconciliacao.com.br` | `renato-souza-rs.github.io` |

Os demais registros da zona são do **e-mail** do domínio — **não remover**. Desde
13/10/2026 o e-mail é **Google Workspace** (usuário `renatosouza@`, e `contato@` é
alias dele): MX `1 smtp.google.com`; TXT `google._domainkey` (DKIM); 2 TXT
`google-site-verification`. Medido em 22/12/2026:

- **SPF**: `v=spf1 include:_spf.google.com ~all`. Só o Google envia pelo domínio.
- **DMARC** (TXT `_dmarc`): `p=reject`. E-mail que não passa por SPF nem DKIM alinhado é
  recusado por quem recebe. Serviço novo que envie em nome do domínio precisa entrar no SPF
  ou assinar com DKIM **antes** do primeiro envio.

O SPF não inclui mais a Hostinger. Recriar os MX dela não basta para voltar à caixa antiga:
o SPF e o DKIM teriam de ser refeitos antes, por causa do `p=reject`.

O site não envia e-mail — a troca de MX não o afeta.

### O certificado não é emitido sozinho

Se o domínio customizado for adicionado ao Pages **antes** do DNS estar completo,
o GitHub não emite o certificado e **não sinaliza erro em lugar nenhum**: o site
continua no ar por HTTP e o Chrome mostra "Não seguro". Ficou assim de 20/06 a
16/08/2026 (57 dias). Corrigir o DNS depois **não** destrava sozinho.

Diagnóstico — o campo `https_certificate` simplesmente não existe na resposta:

```bash
gh api repos/renato-souza-rs/backupconciliacao-site/pages
```

Destravar (remove e re-adiciona o domínio; derruba o site por ~2 min):

```bash
# 1. remover
echo '{"cname":null,"source":{"branch":"main","path":"/"}}' \
  | gh api -X PUT repos/renato-souza-rs/backupconciliacao-site/pages --input -
# 2. aguardar ~60s e re-adicionar
gh api -X PUT repos/renato-souza-rs/backupconciliacao-site/pages \
  -f cname=backupconciliacao.com.br
# 3. após state=approved, forçar HTTPS (boolean exige --input; -f manda string e dá 422)
echo '{"https_enforced":true,"cname":"backupconciliacao.com.br","source":{"branch":"main","path":"/"}}' \
  | gh api -X PUT repos/renato-souza-rs/backupconciliacao-site/pages --input -
```

O remove/re-add gera 2 commits automáticos (`Delete CNAME` / `Create CNAME`) —
rodar `git pull` depois para não ficar atrás do remoto.

### Verificar

```bash
curl -s -o /dev/null -w "%{http_code} ssl=%{ssl_verify_result}\n" https://backupconciliacao.com.br/
```

Esperado: `200 ssl=0` (`ssl_verify_result=0` = cadeia válida). E `http://` deve
responder `301` para `https://`.

### Gotcha do Registro.br

O editor avançado **não permite editar o campo DADOS** de uma linha existente —
é preciso remover a linha e recriá-la. E ele **rejeita salvar vários tipos de
registro numa tacada só** (`POST freedns-advanced` → HTTP 400, sem mensagem na
tela e perdendo as alterações). Salvar em etapas: primeiro os A, depois os AAAA,
depois o CNAME.
