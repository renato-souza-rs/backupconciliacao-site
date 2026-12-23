# CLAUDE.md

Site estático, sem build. O que está no `main` é o que está no ar.

## Testes (rode os dois antes de entregar)

- `python3 scripts/verificar_paginas.py`
- `NODE_PATH=$(npm root -g) node scripts/testar_paginas.js prints`
  - `CHROME_PATH` aponta para um Chrome já instalado; instale só a biblioteca, e só global:
    `PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD=1 npm i -g playwright`.
  - `SO_NOVOS=1` roda só os testes de contato.
- Nunca rode `npm i` na raiz: o verificador leria o `node_modules`.
- Nunca chame o serviço de formulário de verdade em teste: a rota é interceptada.

## Texto que o visitante lê

As regras e os fatos permitidos estão em `docs/marketing/README.md`. Valem também para `title`,
descrições, dados estruturados e mensagens prontas. Editou guia, operadora ou `/sobre/`: rode
`python3 scripts/gerar_llms_full.py`.

## Privacidade

- O que o visitante digitou nunca fica em `href` ou `src` e nunca vai ao `dataLayer`. Abertura de
  WhatsApp ou e-mail com dado digitado: `<button type="button">` e endereço montado no clique.
- Valor vindo do visitante ou do endereço da página: `textContent` e `setAttribute`, nunca `innerHTML`.
- Nenhum cookie, `localStorage` ou `sessionStorage` além de `bc_cookies`.
- Nenhum rastreador ou script externo no HTML: só pelo `site.js`, depois do aceite.

## Git

- Branch `fix/<assunto>` ou `feat/<assunto>`; sem push no `main`. O dono abre o PR e faz o merge.
- Commit em português, `feat(area): verbo no infinitivo`, até 72 caracteres.

## Não toque sem pedido expresso

`CNAME`, a chave IndexNow (`*.txt` de 32 caracteres na raiz), `dados/`, `monitor.js`,
`.github/workflows/monitor-mercado.yml` e `docs/marketing/`.
