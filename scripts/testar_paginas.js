// Teste no navegador (Playwright + Chromium) de todas as páginas do site.
//
// Em 1366 e 390 px, para cada index.html:
//   - sem rolagem horizontal (scrollWidth <= largura da janela);
//   - sem erro de console nem erro de JavaScript;
//   - FAQ visível (#faq) idêntico ao JSON-LD FAQPage, no DOM já renderizado;
//   - na página de venda: formulário na primeira tela, com e sem o aviso de cookies, e a origem;
//   - nos guias, operadoras e sistemas: formulário com Origem certa e evento GA4
//     "click_cta" disparado com a origem do botão do topo.
// Os scripts de terceiros (GA, Metricool) são bloqueados: o teste é do nosso código.
//
// Antes das páginas, o aviso de cookies (LGPD; Guia de Cookies da ANPD), nas duas larguras:
//   - sem escolha: aviso visível, NENHUMA chamada ao Google nem ao Metricool, sem gtag,
//     e os cookies _ga que já existiam são apagados;
//   - "Recusar" e "Aceitar" com o mesmo estilo; recusar grava a escolha e nada carrega;
//   - "Preferências de cookies" no rodapé reabre o aviso; aceitar carrega a medição;
//   - recusar depois de ter aceitado recarrega a página, apaga os cookies e nada carrega.
// Antes de tudo, o contato: o formulário nos dois valores de FORM_SERVICO_ATIVO, com o
// serviço de formulário interceptado (sucesso, erro, demora, silêncio), a origem e a
// campanha no envio e nas mensagens, ?teste=1 e nenhum dado digitado em href, src ou dataLayer.
// As páginas em si são testadas com o aceite já dado (é ele que liga os eventos GA4).
//
// Uso (Playwright instalado; não precisa de package.json no site):
//   npm i -g playwright && npx playwright install chromium
//   NODE_PATH=$(npm root -g) node scripts/testar_paginas.js [pasta-dos-prints]
// Com um Chrome já instalado, sem baixar o navegador do Playwright:
//   PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD=1 npm i -g playwright
//   CHROME_PATH=/caminho/do/chrome NODE_PATH=$(npm root -g) node scripts/testar_paginas.js
// Só os testes de contato, sem percorrer todas as páginas: SO_NOVOS=1 na frente do comando.
// Só os cookies e as páginas, sem os testes de contato: SO_PAGINAS=1 (os dois podem rodar ao mesmo tempo).
const fs = require("fs");
const path = require("path");
const http = require("http");
const { chromium } = require("playwright");

const RAIZ = path.resolve(__dirname, "..");
const PRINTS = process.argv[2] || "";
const TIPOS = { ".html": "text/html; charset=utf-8", ".css": "text/css", ".js": "text/javascript", ".png": "image/png", ".webp": "image/webp", ".json": "application/json", ".txt": "text/plain; charset=utf-8", ".xml": "application/xml" };

// Servidor estático mínimo, igual ao GitHub Pages (pasta/ -> pasta/index.html).
function servidor() {
  return http.createServer((req, res) => {
    let p = decodeURIComponent(req.url.split("?")[0].split("#")[0]);
    if (p.endsWith("/")) p += "index.html";
    const arq = path.join(RAIZ, p);
    if (!arq.startsWith(RAIZ) || !fs.existsSync(arq)) { res.writeHead(404); res.end(); return; }
    res.writeHead(200, { "Content-Type": TIPOS[path.extname(arq)] || "application/octet-stream" });
    fs.createReadStream(arq).pipe(res);
  });
}

function paginas(dir = RAIZ, base = "/") {
  let out = [];
  for (const nome of fs.readdirSync(dir)) {
    if (nome.startsWith(".") || nome === "node_modules" || nome === "scripts") continue;
    const p = path.join(dir, nome);
    if (fs.statSync(p).isDirectory()) out = out.concat(paginas(p, base + nome + "/"));
    else if (nome === "index.html") out.push(base);
  }
  return out.sort();
}

// Aviso de cookies. Contexto novo, sem escolha gravada. Os pedidos a terceiros são
// abortados, mas a TENTATIVA fica registrada em `fora` — é ela que prova se o site
// chamou o Google ou o Metricool.
async function testarCookies(navegador, BASE, largura) {
  const problemas = [];
  const exigir = (ok, msg) => { if (!ok) problemas.push(msg); };
  const ctx = await navegador.newContext({ viewport: { width: largura, height: 900 } });
  const fora = [];
  await ctx.route(url => !url.href.startsWith(BASE), r => { fora.push(new URL(r.request().url()).hostname); return r.abort(); });
  const medicao = () => fora.filter(h => /googletagmanager|google-analytics|metricool/.test(h));
  // Cookies do GA deixados por uma visita de antes de o aviso existir.
  await ctx.addCookies([{ name: "_ga", value: "GA1.1.antigo", url: BASE }, { name: "_ga_WR2TJLGTL4", value: "GS1.1.antigo", url: BASE }]);
  const pg = await ctx.newPage();
  const estado = () => pg.evaluate(() => {
    const f = document.querySelector(".ck");
    let escolha = null;
    try { escolha = (JSON.parse(localStorage.getItem("bc_cookies")) || {}).escolha || null; } catch (_) { escolha = "erro"; }
    return { faixa: !!f && !f.hidden, gtag: typeof window.gtag, fila: (window.dataLayer || []).length, escolha,
             cookieGa: /(^|; )_ga/.test(document.cookie), sw: document.documentElement.scrollWidth,
             pref: !!document.querySelector("footer .copy .ck-pref") };
  });

  // 1) primeira visita, sem escolha
  await pg.goto(BASE + "/", { waitUntil: "load" });
  let e = await estado();
  exigir(e.faixa, "sem escolha: o aviso não apareceu");
  exigir(e.gtag === "undefined" && e.fila === 0, "sem escolha: gtag/dataLayer já existem");
  exigir(medicao().length === 0, "sem escolha: chamou " + medicao().join(", "));
  exigir(!e.cookieGa, "sem escolha: cookie _ga antigo não foi apagado");
  exigir(e.sw <= largura, `aviso causa rolagem horizontal (${e.sw}px)`);
  exigir(e.pref, 'rodapé sem "Preferências de cookies"');
  const iguais = await pg.evaluate(() => {
    const b = [...document.querySelectorAll(".ck [data-ck]")];
    const cara = el => { const c = getComputedStyle(el); return [c.backgroundColor, c.color, c.fontSize, c.fontWeight, c.padding, c.borderTopWidth, c.borderTopColor, Math.round(el.getBoundingClientRect().height)].join("|"); };
    return b.length === 2 && b[0].textContent === "Recusar" && b[1].textContent === "Aceitar" && cara(b[0]) === cara(b[1]);
  });
  exigir(iguais, '"Recusar" e "Aceitar" não têm o mesmo destaque');

  // 2) recusar: grava a escolha, some o aviso, nada carrega — nem depois de recarregar
  await pg.click('.ck [data-ck="recusado"]');
  e = await estado();
  exigir(!e.faixa && e.escolha === "recusado", "recusar: aviso continuou ou a escolha não foi gravada");
  await pg.reload({ waitUntil: "load" });
  e = await estado();
  exigir(!e.faixa, "recusado: o aviso voltou ao recarregar");
  exigir(e.gtag === "undefined" && medicao().length === 0, "recusado: a medição carregou");

  // 3) "Preferências de cookies" reabre; aceitar liga a medição, nesta e nas outras páginas
  await pg.click("footer .copy .ck-pref");
  e = await estado();
  exigir(e.faixa, "Preferências de cookies não reabriu o aviso");
  await pg.click('.ck [data-ck="aceito"]');
  e = await estado();
  exigir(!e.faixa && e.escolha === "aceito", "aceitar: aviso continuou ou a escolha não foi gravada");
  exigir(e.gtag === "function" && e.fila >= 2, "aceitar: gtag não foi ligado");
  exigir(medicao().some(h => /googletagmanager/.test(h)) && medicao().some(h => /metricool/.test(h)), "aceitar: não pediu o Google Analytics e o Metricool");
  fora.length = 0;
  await pg.goto(BASE + "/preco/", { waitUntil: "load" });
  e = await estado();
  exigir(!e.faixa && e.gtag === "function" && medicao().length >= 2, "aceito: a medição não carregou na página seguinte");

  // 4) mudar de ideia: recusar depois de aceitar recarrega, apaga os cookies e não carrega mais
  await pg.evaluate(() => { document.cookie = "_ga=GA1.1.novo; path=/"; });
  await pg.click("footer .copy .ck-pref");
  fora.length = 0;
  await Promise.all([pg.waitForEvent("load"), pg.click('.ck [data-ck="recusado"]')]);
  e = await estado();
  exigir(e.escolha === "recusado" && !e.faixa, "mudar para recusado: a escolha não ficou gravada");
  exigir(e.gtag === "undefined" && medicao().length === 0, "mudar para recusado: a medição continuou depois de recarregar");
  exigir(!e.cookieGa, "mudar para recusado: cookie _ga não foi apagado");
  await ctx.close();
  return problemas;
}

// ----- Contato: nenhum se perde, e chega dizendo de onde veio -----
// O serviço de formulário é SEMPRE interceptado: nenhum teste envia nada de verdade.
// Os dois valores da chave FORM_SERVICO_ATIVO são testados servindo o /site.js com o
// valor trocado, sem gancho de teste no código de produção.
const SERVICO = "formsubmit.co";
const HOME = { url: "/", origem: "form_home", base: "home" };
const GUIA = { url: "/guias/taxa-cielo-acima-do-contrato-posto/", origem: "guia_taxa_cielo_acima_do_contrato_posto", base: "guia_taxa_cielo_acima_do_contrato_posto" };
const VENDA = { url: "/conciliacao-de-cartoes-para-postos/", origem: "lp_cartoes_postos", base: "lp_cartoes_postos" };
// Dados fictícios, com caracteres que quebrariam um HTML ou um endereço montado por concatenação.
const PESSOA = { Nome: 'Fulana "Exemplo" <b>& Cia</b>', Rede: "Rede Fictícia #1 & Filhos", CNPJs: "7", WhatsApp: "(11) 90000-1234" };
const UTM = "utm_source=google&utm_medium=cpc&utm_campaign=busca_jan27";
const OK_JSON = { status: 200, json: { success: "true", message: "ok" } };
const TRAVA_MS = 1600; // um pouco mais que a trava de toque duplo do site (1,5 s)
const espera = ms => new Promise(r => setTimeout(r, ms));

// Abre uma página pronta para o ensaio. `servico(n)` decide a resposta do n-ésimo envio:
// { status, json, atraso } ou null (nunca responde). `janela` é o que o espião de window.open
// devolve: um objeto (a janela abriu; cada chamada guarda a sua cópia) ou null (não abriu).
async function abrirCenario(navegador, BASE, { pagina = HOME, query = "", chave, escolha = "aceito", servico = () => OK_JSON, largura = 1366, altura = 900, relogio = false, janela = { opener: "pai" } }) {
  const ctx = await navegador.newContext({ viewport: { width: largura, height: altura } });
  const c = { ctx, pagina, envios: [], medicao: [], dialogos: 0, avisos: [] };
  await ctx.addInitScript(({ esc, janela }) => {
    if (esc) try { localStorage.setItem("bc_cookies", JSON.stringify({ escolha: esc, em: Date.now() })); } catch (_) {}
    window.__abertas = [];
    window.__prevenidos = [];
    window.open = (url, alvo, opcoes) => { const w = janela && { ...janela }; window.__abertas.push({ url: String(url), alvo, opcoes, gesto: navigator.userActivation.isActive, janela: w }); return w; };
    // Último a ouvir o envio: conta as janelas já abertas dentro do próprio evento e
    // anota se o envio nativo foi cancelado (o formulário nunca pode seguir para o action).
    window.addEventListener("submit", ev => { window.__noEnvio = window.__abertas.length; window.__prevenidos.push(ev.defaultPrevented); });
  }, { esc: escolha, janela });
  await ctx.route(url => !url.href.startsWith(BASE), async rota => {
    const req = rota.request(), host = new URL(req.url()).hostname;
    if (/googletagmanager|google-analytics|metricool/.test(host)) c.medicao.push(host);
    if (host !== SERVICO) return rota.abort();
    const cors = { "access-control-allow-origin": "*", "access-control-allow-headers": "*" };
    if (req.method() === "OPTIONS") return rota.fulfill({ status: 204, headers: cors });
    c.envios.push(JSON.parse(req.postData() || "{}"));
    const r = servico(c.envios.length);
    if (!r) return;
    if (r.atraso) await (typeof r.atraso === "number" ? espera(r.atraso) : r.atraso);
    await rota.fulfill({ status: r.status, headers: cors, contentType: "application/json", body: JSON.stringify(r.json) }).catch(() => {});
  });
  await ctx.route(BASE + "/site.js", rota => {
    const js = fs.readFileSync(path.join(RAIZ, "site.js"), "utf8"), re = /(var FORM_SERVICO_ATIVO = )(true|false);/;
    if (!re.test(js)) c.avisos.push("site.js sem a chave FORM_SERVICO_ATIVO");
    return rota.fulfill({ contentType: "text/javascript", body: js.replace(re, `$1${chave};`) });
  });
  const pg = c.pg = await ctx.newPage();
  pg.setDefaultTimeout(5000);
  pg.on("dialog", d => { c.dialogos++; d.dismiss().catch(() => {}); });
  pg.on("pageerror", e => c.avisos.push("erro de JavaScript: " + e));
  if (relogio) await pg.clock.install();
  await pg.goto(BASE + pagina.url + (query ? "?" + query : ""), { waitUntil: "load" });

  c.preencher = async () => { for (const k of Object.keys(PESSOA)) await pg.fill(`#form-lead [name="${k}"]`, PESSOA[k]); };
  c.enviar = async () => { await c.preencher(); await pg.click("#form-lead button[type=submit]"); };
  c.msg = () => pg.evaluate(() => { const m = document.getElementById("form-msg"); return m.hidden ? "" : m.textContent.replace(/\s+/g, " ").trim(); });
  c.esperarMsg = (texto, limite) => pg.waitForFunction(t => { const m = document.getElementById("form-msg"); return !m.hidden && m.textContent.includes(t); }, texto, { timeout: limite || 3000, polling: 50 }).then(() => true, () => false);
  c.abertas = async () => (await pg.evaluate(() => window.__abertas)).map(a => ({ ...a, texto: new URL(a.url).searchParams.get("text") || "" }));
  c.eventos = nome => pg.evaluate(n => (window.dataLayer || []).map(a => Array.from(a)).filter(a => a[0] === "event" && a[1] === n).map(a => a[2]), nome);
  c.campos = () => pg.evaluate(ks => ks.map(k => document.querySelector(`#form-lead [name="${k}"]`).value), Object.keys(PESSOA));
  c.botao = () => pg.evaluate(() => { const b = document.querySelector("#form-lead button[type=submit]"); return { texto: b.textContent, preso: b.disabled, ocupado: b.getAttribute("aria-busy") }; });
  c.linkPadrao = () => pg.evaluate(() => { const a = document.querySelector("footer a[data-wa]"); return new URL(a.href).searchParams.get("text"); });
  c.clicarMsg = nome => pg.locator("#form-msg").getByRole("button", { name: nome }).click();
  // Dado digitado em href/src do documento ou na fila do Analytics (cru, codificado ou só dígitos).
  c.vazamentos = () => pg.evaluate(p => {
    const agulhas = [];
    for (const k of ["Nome", "Rede", "WhatsApp"]) agulhas.push(p[k], encodeURIComponent(p[k]), encodeURI(p[k]), new URLSearchParams({ v: p[k] }).toString().slice(2));
    agulhas.push(p.WhatsApp.replace(/\D/g, ""));
    const achou = [];
    const olhar = (onde, valor) => { let d = valor; try { d = decodeURIComponent(valor); } catch (_) {} if (agulhas.some(a => valor.includes(a) || d.includes(a))) achou.push(onde); };
    document.querySelectorAll("[href],[src]").forEach(e => ["href", "src"].forEach(at => e.hasAttribute(at) && olhar(`<${e.tagName.toLowerCase()} ${at}>`, e.getAttribute(at))));
    (window.dataLayer || []).forEach(i => Array.from(i).forEach(v => { const o = v && typeof v === "object" ? Object.values(v) : [v]; o.forEach(x => olhar("dataLayer", String(x))); }));
    return achou;
  }, PESSOA);
  return c;
}

const temOsQuatro = t => Object.values(PESSOA).every(v => t.includes(v));
// Espera uma condição do lado do teste (ex.: um pedido interceptado chegar).
const ate = async (cond, limite = 3000) => { const fim = Date.now() + limite; while (Date.now() < fim) { if (cond()) return true; await espera(50); } return cond(); };
const vazio = v => v.every(x => x === "");
const intacto = v => JSON.stringify(v) === JSON.stringify(Object.values(PESSOA));

// Item 10: roda ao fim dos testes 1, 3 e 6, com a janela de e-mail aberta por cima.
async function conferirPrivacidade(c, exigir, comBotoes) {
  if (comBotoes) {
    const tags = await c.pg.evaluate(() => [...document.querySelectorAll("#form-msg .btn")].map(b => b.tagName + "/" + b.getAttribute("type")));
    exigir(tags.length === 2 && tags.every(t => t === "BUTTON/button"), "10: botões com dado digitado não são <button type=button>: " + tags.join(", "));
    await c.clicarMsg("ou envie por e-mail");
    const op = await c.pg.evaluate(() => [...document.querySelectorAll(".em-fundo:not([hidden]) [data-em]")].map(b => b.getAttribute("data-em") + ":" + b.tagName + ":" + b.hasAttribute("href")));
    exigir(op.join() === "gmail:BUTTON:false,outlook:BUTTON:false,app:BUTTON:false,copiar:BUTTON:false", "10: opções de e-mail com dado: " + op.join());
    exigir((await c.vazamentos()).length === 0, "10: dado digitado com a janela de e-mail aberta em " + (await c.vazamentos()).join(", "));
    const antes = (await c.abertas()).length;
    await c.pg.click('.em-fundo [data-em="gmail"]');
    const g = (await c.pg.evaluate(() => window.__abertas)).slice(antes);
    const u = g[0] && new URL(g[0].url);
    exigir(g.length === 1 && u.hostname === "mail.google.com" && u.searchParams.get("su") === "Quero usar e pagar após 30 dias" && temOsQuatro(u.searchParams.get("body")), "10: o Gmail não abriu com assunto e dados");
    await c.pg.waitForFunction(() => document.querySelector(".em-fundo").hidden);
    exigir(await c.pg.evaluate(() => document.activeElement.textContent === "ou envie por e-mail"), "10: o foco não voltou ao botão de e-mail");
  }
  const v = await c.vazamentos();
  exigir(v.length === 0, "10: dado digitado em " + v.join(", "));
}

function testesDeContato() {
  const t = [];
  const teste = (nome, fn) => t.push({ nome, fn });

  for (const pagina of [HOME, GUIA, VENDA]) teste(`1 e 10: chave false abre o WhatsApp com os dados (${pagina.url})`, async (abrir, exigir) => {
    const c = await abrir({ pagina, chave: false });
    await c.enviar();
    exigir(await c.esperarMsg("Abrimos o WhatsApp com os seus dados. É só tocar em Enviar."), "mensagem: " + await c.msg());
    const a = await c.abertas();
    exigir(a.length === 1 && a[0].url.startsWith("https://wa.me/55") && a[0].alvo === "_blank" && a[0].opcoes === undefined && a[0].gesto, "window.open: " + JSON.stringify(a));
    exigir(a[0] && a[0].janela && a[0].janela.opener === null, "a janela do WhatsApp ficou com opener");
    exigir(await c.pg.evaluate(() => window.__noEnvio) === 1, "a janela não abriu dentro do próprio envio");
    exigir(a[0] && temOsQuatro(a[0].texto), "faltam dados na mensagem");
    exigir(a[0] && a[0].texto.endsWith(` (ref. form_${pagina.base})`), "referência: " + (a[0] && a[0].texto.slice(-60)));
    exigir((await c.eventos("lead_whatsapp")).map(e => e.origem).join() === "form_" + pagina.base, "lead_whatsapp não entrou na fila");
    exigir((await c.eventos("generate_lead")).length === 0, "generate_lead sem sucesso do serviço");
    exigir(intacto(await c.campos()), "o formulário foi limpo");
    // Corrigiu um campo depois de enviar: a nova abertura leva o valor corrigido.
    await c.pg.fill('#form-lead [name="CNPJs"]', "8");
    await espera(TRAVA_MS); // antes disso a segunda abertura seria tratada como toque duplo (1d)
    await c.clicarMsg("Abrir o WhatsApp de novo");
    const b = await c.abertas();
    exigir(b.length === 2 && b[1].texto.includes("Postos (CNPJs): 8;") && b[1].janela.opener === null && (await c.eventos("lead_whatsapp")).length === 2, "Abrir o WhatsApp de novo");
    await c.pg.fill('#form-lead [name="CNPJs"]', PESSOA.CNPJs);
    await conferirPrivacidade(c, exigir, true);
    exigir(c.envios.length === 0, "chamou o serviço de formulário");
  });

  // Navegador que não abre janela nova (alguns navegadores internos de aplicativo): a própria
  // aba vai para o WhatsApp. O wa.me responde 204 aqui, então o navegador fica na página.
  teste("1c: sem janela nova, a própria aba vai para o WhatsApp", async (abrir, exigir) => {
    const c = await abrir({ chave: false, janela: null });
    const idas = [];
    await c.ctx.route("https://wa.me/**", r => { idas.push(new URL(r.request().url()).searchParams.get("text") || ""); return r.fulfill({ status: 204 }); });
    await c.enviar();
    exigir(await ate(() => idas.length === 1), "o envio não levou a própria aba ao wa.me");
    exigir(idas[0] && temOsQuatro(idas[0]) && idas[0].endsWith(" (ref. form_home)"), "mensagem na própria aba: " + (idas[0] || "").slice(-60));
    exigir(await c.esperarMsg("Abrimos o WhatsApp com os seus dados.") && (await c.eventos("lead_whatsapp")).length === 1, "lead_whatsapp depois do envio pela própria aba");
    await espera(TRAVA_MS);
    await c.clicarMsg("Abrir o WhatsApp de novo");
    exigir(await ate(() => idas.length === 2), "Abrir o WhatsApp de novo não levou a própria aba ao wa.me");
    exigir(idas[1] && temOsQuatro(idas[1]) && idas[1].endsWith(" (ref. form_home)") && (await c.eventos("lead_whatsapp")).length === 2, "segunda ida pela própria aba");
    const a = await c.abertas();
    exigir(a.length === 2 && a.every(x => x.alvo === "_blank" && x.opcoes === undefined && x.janela === null), "window.open: " + JSON.stringify(a));
    exigir(c.envios.length === 0, "chamou o serviço de formulário");
  });

  // Toque duplo: nenhuma abertura do WhatsApp com dados menos de 1,5 s depois da anterior.
  // O segundo toque pode ser outro envio ou cair no botão que o aviso acabou de criar (a
  // página rola para mostrar o aviso, e o botão novo para debaixo do dedo).
  teste("1d: toque duplo abre uma janela só", async (abrir, exigir) => {
    const c = await abrir({ chave: false });
    const conta = async () => `${(await c.abertas()).length} janela(s) e ${(await c.eventos("lead_whatsapp")).length} lead_whatsapp`;
    const de_novo = () => c.pg.evaluate(() => [...document.querySelectorAll("#form-msg button")].find(b => b.textContent === "Abrir o WhatsApp de novo").click());
    await c.preencher();
    await c.pg.dblclick("#form-lead button[type=submit]");
    exigir(await c.esperarMsg("Abrimos o WhatsApp com os seus dados."), "mensagem: " + await c.msg());
    exigir(await conta() === "1 janela(s) e 1 lead_whatsapp", "clique duplo no envio: " + await conta());
    await de_novo();
    exigir(await conta() === "1 janela(s) e 1 lead_whatsapp", "segundo toque no botão do aviso, logo depois do envio: " + await conta());
    await espera(TRAVA_MS);
    await c.pg.click("#form-lead button[type=submit]");
    exigir(await conta() === "2 janela(s) e 2 lead_whatsapp", "o envio feito depois da trava não abriu de novo: " + await conta());
    await espera(TRAVA_MS);
    await de_novo(); await de_novo();
    exigir(await conta() === "3 janela(s) e 3 lead_whatsapp", "clique duplo no botão do aviso: " + await conta());
    const p = await c.pg.evaluate(() => window.__prevenidos);
    exigir(p.length === 3 && p.every(Boolean), "envio que seguiria para o action do formulário: " + JSON.stringify(p));
    exigir(c.envios.length === 0, "chamou o serviço de formulário");
  });

  teste("1b: campo obrigatório só com espaços não abre nada", async (abrir, exigir) => {
    const c = await abrir({ chave: false });
    await c.preencher();
    await c.pg.fill('#form-lead [name="Nome"]', "   ");
    await c.pg.click("#form-lead button[type=submit]");
    exigir((await c.abertas()).length === 0 && await c.msg() === "", "abriu o WhatsApp com campo vazio");
  });

  teste("1e: pontas aparadas no envio e digitação inválida preservada no campo de postos", async (abrir, exigir) => {
    let c = await abrir({ chave: true });
    await c.preencher();
    const texto = ["Nome", "Rede", "WhatsApp"];
    for (const k of texto) await c.pg.fill(`#form-lead [name="${k}"]`, `  ${PESSOA[k]}  `);
    await c.pg.click("#form-lead button[type=submit]");
    await c.esperarMsg("Recebido!");
    const e = c.envios[0] || {};
    exigir(texto.every(k => e[k] === PESSOA[k]), "envio com espaços nas pontas: " + JSON.stringify(texto.map(k => e[k])));

    // "1e" num campo numérico: o navegador guarda o texto, devolve value vazio (badInput) e
    // barra o envio antes de o nosso código rodar.
    c = await abrir({ chave: false });
    await c.preencher();
    await c.pg.fill('#form-lead [name="CNPJs"]', "");
    await c.pg.locator('#form-lead [name="CNPJs"]').pressSequentially("1e");
    await c.pg.click("#form-lead button[type=submit]");
    await espera(200);
    const digitado = () => c.pg.evaluate(() => document.querySelector('#form-lead [name="CNPJs"]').validity.badInput);
    exigir(await digitado() && (await c.pg.evaluate(() => window.__prevenidos)).length === 0, "o navegador deixou passar o número inválido");
    // Se o envio chegar ao código mesmo assim (navegador sem essa barreira), ele não escreve
    // no campo: escrever apagaria o que a pessoa digitou e trocaria o aviso por "preencha".
    await c.pg.evaluate(() => document.getElementById("form-lead").dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })));
    exigir(await digitado(), "o código apagou o que foi digitado no campo de postos");
    exigir((await c.abertas()).length === 0 && await c.msg() === "" && c.envios.length === 0, "enviou com número inválido");
  });

  teste("2: chave true, sucesso", async (abrir, exigir) => {
    const c = await abrir({ chave: true });
    await c.enviar();
    exigir(await c.esperarMsg("Recebido! Retornamos pelo WhatsApp informado."), "mensagem: " + await c.msg());
    exigir(vazio(await c.campos()), "o formulário não foi limpo");
    exigir((await c.eventos("generate_lead")).map(e => e.origem).join() === "form_home", "generate_lead");
    const l = await c.pg.evaluate(() => { const a = document.querySelector("#form-msg a"); return a && { t: a.textContent, m: new URL(a.href).searchParams.get("text") }; });
    exigir(l && l.t === "Quer adiantar? Fale agora pelo WhatsApp" && l.m.endsWith(" (ref. pos_envio_home)") && !Object.values(PESSOA).filter(v => v.length > 1).some(v => l.m.includes(v)), "link pós-envio: " + JSON.stringify(l));
    const b = await c.botao();
    exigir(!b.preso && b.ocupado === null && b.texto.includes("Quero usar e pagar após 30 dias"), "botão: " + JSON.stringify(b));
    exigir((await c.abertas()).length === 0, "abriu janela sem pedido da pessoa");
  });

  teste("3 e 10: chave true, HTTP 500", async (abrir, exigir) => {
    const c = await abrir({ chave: true, servico: () => ({ status: 500, json: { message: "Server Error" } }) });
    await c.enviar();
    exigir(await c.esperarMsg("Não conseguimos registrar pelo formulário agora. Seus dados não foram perdidos: envie pelo WhatsApp.", 4000), "mensagem: " + await c.msg());
    exigir(intacto(await c.campos()), "o formulário foi limpo");
    exigir((await c.eventos("form_erro")).map(e => e.origem + "/" + e.motivo).join() === "form_home/http_500", "form_erro: " + JSON.stringify(await c.eventos("form_erro")));
    await c.clicarMsg("Enviar meus dados pelo WhatsApp");
    const a = await c.abertas();
    exigir(a.length === 1 && a[0].gesto && temOsQuatro(a[0].texto) && a[0].texto.endsWith(" (ref. reserva_home)") && a[0].janela.opener === null, "WhatsApp de reserva: " + JSON.stringify(a));
    exigir((await c.eventos("lead_whatsapp")).map(e => e.origem).join() === "reserva_home", "lead_whatsapp");
    await conferirPrivacidade(c, exigir, true);
  });

  teste("3b: motivos recusado e rede", async (abrir, exigir) => {
    for (const [r, motivo] of [[{ status: 200, json: { success: "false" } }, "recusado"], [{ status: 200, json: null }, "recusado"], ["rede", "rede"]]) {
      const c = await abrir({ chave: true, servico: () => r });
      if (r === "rede") await c.ctx.route("https://" + SERVICO + "/**", x => x.abort());
      await c.enviar();
      exigir(await c.esperarMsg("Seus dados não foram perdidos"), "mensagem: " + await c.msg());
      const e = (await c.eventos("form_erro")).map(x => x.motivo).join();
      exigir(e === motivo, `motivo ${e} (esperado ${motivo})`);
    }
  });

  teste("4: chave true, sucesso aos 6 segundos", async (abrir, exigir) => {
    const c = await abrir({ chave: true, servico: () => ({ ...OK_JSON, atraso: 6000 }) });
    await c.enviar();
    const b = await c.botao();
    exigir(b.preso && b.texto === "Enviando…" && b.ocupado === "true", "botão durante o envio: " + JSON.stringify(b));
    await espera(2000);
    exigir(await c.msg() === "", "aviso de demora antes dos 3 segundos");
    exigir(await c.esperarMsg("Está demorando. Para não esperar, envie agora pelo WhatsApp:", 2000), "sem aviso de demora: " + await c.msg());
    exigir(await c.pg.locator("#form-msg button").count() === 2, "aviso de demora sem os dois botões");
    exigir(await c.esperarMsg("Recebido! Retornamos pelo WhatsApp informado.", 4500), "sem recebido: " + await c.msg());
    exigir((await c.eventos("generate_lead")).length === 1 && (await c.eventos("form_erro")).length === 0, "eventos");
  });

  teste("5: chave true, sem resposta", async (abrir, exigir) => {
    const c = await abrir({ chave: true, servico: () => null });
    const antes = (await c.botao()).texto;
    await c.enviar();
    exigir(await c.esperarMsg("Está demorando.", 4000), "sem aviso de demora em 4 s");
    await espera(15000);
    exigir((await c.msg()).startsWith("Está demorando."), "falhou antes dos 20 segundos");
    exigir(await c.esperarMsg("Não conseguimos registrar pelo formulário agora.", 4000), "sem bloco de falha aos 20 s");
    const b = await c.botao();
    exigir(!b.preso && b.texto === antes && b.ocupado === null, "botão: " + JSON.stringify(b));
    exigir((await c.eventos("form_erro")).map(e => e.motivo).join() === "tempo_esgotado", "motivo");
  });

  // Depois dos 20 segundos o envio continua vivo. Relógio simulado: não espera de verdade.
  teste("5b: resposta depois dos 20 segundos, e segundo envio por cima", async (abrir, exigir) => {
    const soltar = [];
    const pendente = r => () => ({ ...r, atraso: new Promise(ok => soltar.push(ok)) });
    let c = await abrir({ chave: true, relogio: true, servico: pendente(OK_JSON) });
    await c.enviar(); await c.pg.clock.runFor(20500);
    exigir(await c.esperarMsg("Não conseguimos registrar"), "sem falha aos 20 s");
    soltar[0]();
    exigir(await c.esperarMsg("Recebido!") && vazio(await c.campos()) && (await c.eventos("generate_lead")).length === 1, "sucesso tardio não trocou a falha pelo recebido");

    soltar.length = 0;
    c = await abrir({ chave: true, relogio: true, servico: pendente({ status: 500, json: {} }) });
    await c.enviar(); await c.pg.clock.runFor(20500);
    await c.esperarMsg("Não conseguimos registrar");
    soltar[0](); await espera(300);
    exigir((await c.eventos("form_erro")).map(e => e.motivo).join() === "tempo_esgotado", "falha tardia não foi ignorada");

    // 1º esgota, a pessoa envia de novo, o 1º chega: um contato só, sem o 2º desfazer o recebido.
    soltar.length = 0;
    c = await abrir({ chave: true, relogio: true, servico: n => pendente(n === 1 ? OK_JSON : { status: 500, json: {} })() });
    await c.enviar(); await c.pg.clock.runFor(20500);
    await c.pg.click("#form-lead button[type=submit]");
    exigir((await c.botao()).preso, "segundo envio não começou");
    soltar[0]();
    exigir(await c.esperarMsg("Recebido!"), "1º sucesso não apareceu");
    soltar[1](); await espera(300); await c.pg.clock.runFor(21000);
    exigir((await c.msg()).startsWith("Recebido!") && !(await c.botao()).preso, "o segundo envio desfez o recebido");
    exigir((await c.eventos("generate_lead")).length === 1 && (await c.eventos("form_erro")).length === 1, "eventos em dobro");
  });

  for (const escolha of ["aceito", "recusado"]) {
    const sufixo = escolha === "recusado" ? " com Recusar (12)" : "";
    const semMedicao = async (c, exigir) => {
      if (escolha !== "recusado") return;
      exigir(await c.pg.evaluate(() => typeof window.gtag) === "undefined", "12: gtag existe com Recusar");
      exigir(c.medicao.length === 0, "12: chamou " + c.medicao.join(", "));
    };
    teste("6 e 10: campanha nos links, no envio e na mensagem" + sufixo, async (abrir, exigir) => {
      const c = await abrir({ chave: true, escolha, query: UTM + "&gclid=abc123&gbraid=g1&wbraid=w1" });
      const ruins = await c.pg.evaluate(u => {
        const ls = [...document.querySelectorAll('a[href^="/"]:not([href^="//"])')].map(a => a.getAttribute("href"));
        return { n: ls.length, r: ls.filter(h => !h.split("#")[0].includes(u) || /gclid|gbraid|wbraid/.test(h)), fora: [...document.querySelectorAll("link,script,img,a")].filter(e => !/^\/(?!\/)/.test(e.getAttribute("href") || "") || e.tagName !== "A").map(e => e.getAttribute("href") || e.getAttribute("src") || "").filter(h => /utm_/.test(h)), next: document.querySelector('[name="_next"]').value };
      }, UTM);
      exigir(ruins.n > 10 && ruins.r.length === 0, `links internos sem os três parâmetros: ${ruins.r.slice(0, 3).join(", ")}`);
      exigir(ruins.fora.length === 0 && !/utm_/.test(ruins.next), "campanha fora dos links internos: " + ruins.fora.join(", "));
      // Link criado depois do carregamento (é o que o monitor.js faz), com parâmetro e âncora próprios.
      const novo = await c.pg.evaluate(() => {
        const a = document.createElement("a"); a.href = "/preco/?x=1&utm_medium=proprio#planos"; document.body.appendChild(a);
        window.addEventListener("click", e => e.preventDefault(), { once: true }); a.click(); return a.getAttribute("href");
      });
      exigir(novo === "/preco/?x=1&utm_medium=proprio&utm_source=google&utm_campaign=busca_jan27#planos", "link criado depois: " + novo);
      const wa = await c.pg.evaluate(() => [...document.querySelectorAll("a[data-wa]")].map(a => [a.getAttribute("data-origem") || (a.classList.contains("wa-float") ? "botao_flutuante" : "link"), new URL(a.href).searchParams.get("text")]));
      exigir(wa.length > 2 && wa.every(([o, m]) => m.endsWith(` (ref. ${o} · busca_jan27)`)), "referência nos links de WhatsApp: " + JSON.stringify(wa.map(w => w[1].slice(-45))));
      await c.enviar();
      await c.esperarMsg("Recebido!");
      const e = c.envios[0] || {};
      exigir(e.Campanha === "google / cpc / busca_jan27" && e.Pagina === "/" && e.Origem === "form_home", "envio: " + JSON.stringify({ C: e.Campanha, P: e.Pagina, O: e.Origem }));
      await conferirPrivacidade(c, exigir, false);
      await semMedicao(c, exigir);
    });
    teste("7: sem campanha" + sufixo, async (abrir, exigir) => {
      const c = await abrir({ chave: true, escolha });
      const cru = [...fs.readFileSync(path.join(RAIZ, "index.html"), "utf8").matchAll(/<a\b[^>]*?\shref="(\/(?!\/)[^"]*)"/g)].map(m => m[1]);
      const agora = await c.pg.evaluate(() => [...document.querySelectorAll('a[href^="/"]:not([href^="//"])')].filter(a => !a.closest(".ck, .mm-radar-drop")).map(a => a.getAttribute("href")));
      exigir(cru.length > 10 && JSON.stringify(cru) === JSON.stringify(agora), `links alterados (${cru.length} no HTML, ${agora.length} na página)`);
      await c.enviar();
      await c.esperarMsg("Recebido!");
      exigir((c.envios[0] || {}).Campanha === "", "Campanha: " + JSON.stringify((c.envios[0] || {}).Campanha));
      await semMedicao(c, exigir);
    });
    teste("11: nada gravado no aparelho" + sufixo, async (abrir, exigir) => {
      const c = await abrir({ chave: true, escolha, query: UTM });
      await Promise.all([c.pg.waitForEvent("load"), c.pg.evaluate(() => document.querySelector('footer a[href^="/sobre/"]').click())]);
      exigir(new URL(c.pg.url()).search === "?" + UTM, "a campanha não chegou à segunda página: " + c.pg.url());
      await c.enviar();
      await c.esperarMsg("Recebido!");
      exigir((c.envios[0] || {}).Campanha === "google / cpc / busca_jan27" && c.envios[0].Pagina === "/sobre/", "envio na segunda página");
      const g = await c.pg.evaluate(() => ({ s: sessionStorage.length, l: Object.keys(localStorage).join(), c: document.cookie }));
      exigir(g.s === 0 && g.l === "bc_cookies" && g.c === "" && (await c.ctx.cookies()).length === 0, "armazenamento: " + JSON.stringify(g));
      await semMedicao(c, exigir);
    });
  }

  teste("8: ?teste=1 não conta como contato", async (abrir, exigir) => {
    for (const status of [200, 500]) {
      const c = await abrir({ chave: false, query: "teste=1&" + UTM, servico: () => status === 200 ? OK_JSON : { status, json: {} } });
      exigir(await c.pg.evaluate(() => ![...document.querySelectorAll("a[href]")].some(a => a.getAttribute("href").includes("teste=1"))), "teste=1 foi para um link");
      exigir((await c.linkPadrao()).startsWith("[TESTE] "), "mensagem padrão sem [TESTE]");
      await c.enviar();
      exigir(await c.esperarMsg(status === 200 ? "Recebido!" : "Não conseguimos registrar"), "mensagem: " + await c.msg());
      exigir(c.envios.length === 1 && c.envios[0]._subject.startsWith("[TESTE] "), "serviço não chamado ou assunto sem [TESTE]");
      if (status === 200) {
        exigir((await c.pg.evaluate(() => new URL(document.querySelector("#form-msg a").href).searchParams.get("text"))).startsWith("[TESTE] "), "link pós-envio sem [TESTE]");
      } else {
        await c.clicarMsg("Enviar meus dados pelo WhatsApp");
        const a = await c.abertas();
        exigir(a.length === 1 && a[0].texto.startsWith("[TESTE] ") && temOsQuatro(a[0].texto), "WhatsApp sem [TESTE]");
        // O e-mail aberto pelo aviso também diz que é ensaio (fora do ensaio: teste 10).
        await c.clicarMsg("ou envie por e-mail");
        await c.pg.click('.em-fundo [data-em="gmail"]');
        const g = (await c.abertas())[1];
        const su = g ? new URL(g.url).searchParams.get("su") : null;
        exigir(su === "[TESTE] Quero usar e pagar após 30 dias", "assunto do e-mail do ensaio: " + su);
      }
      for (const ev of ["generate_lead", "lead_whatsapp", "form_erro"]) exigir((await c.eventos(ev)).length === 0, ev + " disparou no ensaio");
    }
  });

  teste("9: campanha maliciosa não vira HTML", async (abrir, exigir) => {
    const imagens = c => c.pg.evaluate(() => document.querySelectorAll("img").length);
    const limpo = await abrir({ chave: true, servico: () => ({ status: 500, json: {} }) });
    await limpo.enviar(); await limpo.esperarMsg("Não conseguimos");
    const c = await abrir({ chave: true, query: "utm_campaign=%27%22%3E%3Cimg%20src%3Dx%20onerror%3Dalert(1)%3E", servico: () => ({ status: 500, json: {} }) });
    await c.enviar();
    await c.esperarMsg("Não conseguimos");
    await c.clicarMsg("Enviar meus dados pelo WhatsApp");
    await espera(300);
    exigir(c.dialogos === 0 && await imagens(c) === await imagens(limpo), "abriu diálogo ou criou <img>");
    exigir((c.envios[0] || {}).Campanha === "imgsrcxonerroralert1", "Campanha: " + (c.envios[0] || {}).Campanha);
    exigir((await c.abertas())[0].texto.endsWith(" (ref. reserva_home · imgsrcxonerroralert1)"), "referência");
  });

  teste("9b: campanha com palavra vetada, vazia depois da limpeza e com os cinco parâmetros", async (abrir, exigir) => {
    let c = await abrir({ chave: true, query: "utm_term=t&utm_content=c&utm_campaign=Teste_GRATIS&utm_medium=m&utm_source=%21%21" });
    exigir((await c.linkPadrao()).endsWith(" (ref. rodape · campanha)"), "mensagem: " + (await c.linkPadrao()).slice(-50));
    await c.enviar(); await c.esperarMsg("Recebido!");
    exigir((c.envios[0] || {}).Campanha === "m / Teste_GRATIS / c / t", "Campanha: " + (c.envios[0] || {}).Campanha);
    exigir(await c.pg.evaluate(() => !document.querySelector('footer a[href^="/preco/"]').href.includes("utm_source")), "parâmetro vazio foi propagado");
  });

  for (const chave of [false, true]) teste(`13: 390×740 com o aviso de cookies aberto (chave ${chave})`, async (abrir, exigir) => {
    const c = await abrir({ chave, escolha: null, largura: 390, altura: 740, servico: () => ({ status: 500, json: {} }) });
    await c.preencher();
    // Pior caso: o botão de envio encostado no aviso, então a mensagem nasce atrás dele.
    const p = await c.pg.evaluate(async () => {
      document.documentElement.style.scrollBehavior = "auto";
      const b = document.querySelector("#form-lead button[type=submit]"), f = document.querySelector(".ck");
      window.scrollBy(0, b.getBoundingClientRect().bottom - f.getBoundingClientRect().top + 4);
      document.documentElement.style.scrollBehavior = "";
      const r = b.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, faixa: !f.hidden };
    });
    exigir(p.faixa, "o aviso de cookies não está aberto");
    await c.pg.mouse.click(p.x, p.y);
    exigir(await c.esperarMsg(chave ? "Não conseguimos registrar" : "Abrimos o WhatsApp"), "mensagem: " + await c.msg());
    await espera(1200); // rolagem suave
    const v = await c.pg.evaluate(() => [...document.querySelectorAll("#form-msg button")].map(b => { const r = b.getBoundingClientRect(), e = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return !!e && b.contains(e); }));
    exigir(v.length === 2 && v.every(Boolean), "botões encobertos: " + v.join());
    exigir(await c.pg.evaluate(() => document.documentElement.scrollWidth) <= 390, "rolagem horizontal");
    if (PRINTS) { fs.mkdirSync(PRINTS, { recursive: true }); await c.pg.screenshot({ path: path.join(PRINTS, `contato-390-${chave ? "falha" : "whatsapp"}.jpg`), type: "jpeg", quality: 80 }); }
  });

  if (PRINTS) teste("prints do aviso em 1366 px", async abrir => {
    fs.mkdirSync(PRINTS, { recursive: true });
    for (const [nome, chave, servico] of [["whatsapp", false], ["demora", true, () => null], ["falha", true, () => ({ status: 500, json: {} })], ["recebido", true, () => OK_JSON]]) {
      const c = await abrir({ chave, servico });
      await c.enviar();
      await c.pg.waitForFunction(() => !document.getElementById("form-msg").hidden);
      await c.pg.locator("#contato").screenshot({ path: path.join(PRINTS, `contato-1366-${nome}.jpg`), type: "jpeg", quality: 80 });
    }
  });

  // Página de venda: o formulário precisa aparecer sem rolar, com e sem o aviso de cookies.
  for (const [largura, altura] of [[1366, 768], [390, 740]]) for (const escolha of [null, "aceito"]) {
    const situacao = `${largura}×${altura} ${escolha ? "sem" : "com"} o aviso de cookies`;
    teste(`16: primeira tela da página de venda, ${situacao}`, async (abrir, exigir) => {
      const c = await abrir({ pagina: VENDA, chave: false, escolha, largura, altura });
      const m = await c.pg.evaluate(() => {
        const cx = e => { const r = e.getBoundingClientRect(); return { x: r.left, y: r.top, d: r.right, b: r.bottom }; };
        // Visível de verdade: nada por cima do meio do elemento (é onde o aviso de cookies atrapalha).
        const livre = e => { const r = e.getBoundingClientRect(), t = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return !!t && (e.contains(t) || t.contains(e)); };
        const f = document.getElementById("form-lead"), campo = f.elements.Nome, lead = document.querySelector("main .lead"), ck = document.querySelector(".ck");
        return { form: cx(f), campo: cx(campo), rotulo: cx(campo.closest("label")), h1: cx(document.querySelector("h1")), campoLivre: livre(campo),
                 botaoLivre: livre(f.querySelector("button[type=submit]")), linhas: Math.round(lead.getBoundingClientRect().height / parseFloat(getComputedStyle(lead).lineHeight)),
                 aviso: !!ck && !ck.hidden, dentro: !!f.closest("#contato"), forms: document.forms.length, sw: document.documentElement.scrollWidth };
      });
      exigir(m.aviso === !escolha, "aviso de cookies fora do esperado");
      exigir(m.dentro && m.forms === 1, "formulário fora de #contato ou mais de um na página");
      exigir(m.sw <= largura, `rolagem horizontal (${m.sw}px)`);
      exigir(m.campoLivre, "o primeiro campo está encoberto");
      if (largura > 880) {
        exigir(m.form.b <= altura, `o formulário termina em ${Math.round(m.form.b)}px (máx. ${altura})`);
        exigir(m.form.x >= m.h1.d && m.form.y < m.h1.b + 200, "o formulário não está ao lado do texto");
        exigir(m.botaoLivre, "o botão de envio está encoberto");
      } else {
        exigir(m.rotulo.y < 600 && m.campo.y < 600, `rótulo em ${Math.round(m.rotulo.y)}px e campo em ${Math.round(m.campo.y)}px (máx. 600)`);
        exigir(m.linhas <= 3, `parágrafo de abertura com ${m.linhas} linhas (máx. 3)`);
      }
      if (PRINTS) { fs.mkdirSync(PRINTS, { recursive: true }); await c.pg.screenshot({ path: path.join(PRINTS, `venda-${largura}-vazio${escolha ? "" : "-com-aviso"}.png`) }); }
    });
  }

  teste("17: página de venda, referência com a campanha no fim", async (abrir, exigir) => {
    const c = await abrir({ pagina: VENDA, chave: false, query: UTM });
    await c.enviar();
    exigir(await c.esperarMsg("Abrimos o WhatsApp com os seus dados."), "mensagem: " + await c.msg());
    const a = await c.abertas();
    exigir(a.length === 1 && temOsQuatro(a[0].texto) && a[0].texto.endsWith(" (ref. form_lp_cartoes_postos · busca_jan27)"), "referência: " + (a[0] && a[0].texto.slice(-60)));
    exigir(c.envios.length === 0, "chamou o serviço de formulário");
    const w = await c.pg.evaluate(() => [...document.querySelectorAll('main a[data-wa][data-origem="lp_cartoes_postos"]')].map(e => new URL(e.href).searchParams.get("text")));
    exigir(w.length > 0 && w.every(t => t.endsWith(" (ref. lp_cartoes_postos · busca_jan27)")), "botões de WhatsApp: " + JSON.stringify(w));
  });

  if (PRINTS) teste("prints da página de venda depois do envio", async (abrir, exigir) => {
    fs.mkdirSync(PRINTS, { recursive: true });
    for (const [largura, altura] of [[1366, 768], [390, 740]]) for (const [nome, chave, texto] of [["whatsapp", false, "Abrimos o WhatsApp"], ["recebido", true, "Recebido!"]]) {
      const c = await abrir({ pagina: VENDA, chave, largura, altura });
      await c.enviar();
      exigir(await c.esperarMsg(texto), "mensagem: " + await c.msg());
      await espera(800); // rolagem suave
      exigir(await c.pg.evaluate(() => { const r = document.getElementById("form-msg").getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight; }), `${largura}px ${nome}: o aviso ficou fora da tela`);
      await c.pg.screenshot({ path: path.join(PRINTS, `venda-${largura}-${nome}.png`) });
    }
  });

  teste("14: ?enviado=1 e eventos de clique continuam", async (abrir, exigir) => {
    let c = await abrir({ chave: false, query: "enviado=1" });
    exigir(await c.msg() === "Recebido! Retornamos pelo WhatsApp informado.", "enviado=1: " + await c.msg());
    c = await abrir({ chave: false, pagina: GUIA });
    const clicar = sel => c.pg.evaluate(s => { window.addEventListener("click", e => e.preventDefault(), { once: true }); document.querySelector(s).click(); }, sel);
    await clicar("footer a[data-wa]"); await clicar(".wa-float"); await clicar('footer a[href^="mailto:"]'); await clicar(".page-hero a[data-origem]");
    const w = await c.eventos("click_whatsapp");
    exigir(w.map(e => e.origem).join() === "rodape,botao_flutuante" && w.every(e => /^https:\/\/wa\.me\/\d+$/.test(e.link_url)), "click_whatsapp: " + JSON.stringify(w));
    const m = await c.eventos("click_email");
    exigir(m.map(e => e.origem + e.link_url).join() === "rodapemailto:contato@backupconciliacao.com.br", "click_email: " + JSON.stringify(m));
    exigir((await c.eventos("click_cta")).map(e => e.origem).join() === "topo_" + GUIA.origem, "click_cta");
  });

  teste("15: janela de e-mail dos links mailto, com a referência no corpo", async (abrir, exigir) => {
    const c = await abrir({ chave: false, query: UTM });
    await c.pg.click('#contato a[href^="mailto:"]');
    const o = await c.pg.evaluate(() => [...document.querySelectorAll(".em-fundo [data-em]")].map(e => ({ o: e.getAttribute("data-em"), tag: e.tagName, href: e.getAttribute("href") || "" })));
    exigir(o.map(x => x.o + x.tag).join() === "gmailA,outlookA,appA,copiarBUTTON", "opções: " + JSON.stringify(o.map(x => x.o + x.tag)));
    const corpos = o.slice(0, 3).map(x => new URL(x.href).searchParams.get("body"));
    exigir(corpos.every(b => b.startsWith("Olá! Quero começar a usar na minha rede") && b.endsWith(" (ref. cta_home · busca_jan27)")), "corpo: " + JSON.stringify(corpos.map(b => b.slice(-50))));
    exigir(await c.pg.evaluate(() => document.activeElement.getAttribute("data-em")) === "gmail", "foco na primeira opção");
    await c.pg.keyboard.press("Escape");
    exigir(await c.pg.evaluate(() => document.querySelector(".em-fundo").hidden && document.activeElement.matches('#contato a[href^="mailto:"]')), "Esc não fechou ou o foco não voltou");
  });
  return t;
}

async function testarContato(navegador, BASE) {
  let falhas = 0;
  for (const { nome, fn } of testesDeContato()) {
    const problemas = [], abertos = [];
    const exigir = (ok, msg) => { if (!ok) problemas.push(msg); };
    try {
      await fn(async op => { const c = await abrirCenario(navegador, BASE, op); abertos.push(c); return c; }, exigir);
    } catch (e) { problemas.push("parou em: " + String(e.message || e).split("\n")[0]); }
    for (const c of abertos) { problemas.push(...c.avisos); await c.ctx.close(); }
    if (problemas.length) falhas++;
    console.log(`${problemas.length ? "ERR" : "OK "} contato ${nome}${problemas.length ? "\n      " + [...new Set(problemas)].join("\n      ") : ""}`);
  }
  return falhas;
}

(async () => {
  const srv = servidor().listen(0, "127.0.0.1");
  await new Promise(r => srv.on("listening", r));
  const BASE = "http://127.0.0.1:" + srv.address().port;
  const navegador = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {});
  const soNovos = process.env.SO_NOVOS === "1";
  let falhas = process.env.SO_PAGINAS === "1" ? 0 : await testarContato(navegador, BASE);
  if (!soNovos) for (const largura of [1366, 390]) {
    const pc = await testarCookies(navegador, BASE, largura);
    if (pc.length) falhas++;
    console.log(`${pc.length ? "ERR" : "OK "} ${largura}px aviso de cookies${pc.length ? "  " + pc.join("; ") : ""}`);
  }
  if (!soNovos) for (const largura of [1366, 390]) {
    const ctx = await navegador.newContext({ viewport: { width: largura, height: 900 } });
    // As páginas são testadas com o aceite dado: sem ele o site não define gtag e os
    // eventos click_cta não existem (o aviso em si é testado acima).
    await ctx.addInitScript(() => { try { localStorage.setItem("bc_cookies", JSON.stringify({ escolha: "aceito", em: Date.now() })); } catch (_) {} });
    await ctx.route(url => !url.href.startsWith(BASE), r => r.abort());
    for (const p of paginas()) {
      const pg = await ctx.newPage();
      const erros = [];
      pg.on("console", m => { if (m.type() === "error" && !/net::ERR_FAILED|Failed to load resource/.test(m.text())) erros.push(m.text()); });
      pg.on("pageerror", e => erros.push(String(e)));
      await pg.goto(BASE + p, { waitUntil: "load" });
      const r = await pg.evaluate(() => {
        const norm = s => s.replace(/\s+/g, " ").trim();
        const visivel = [...document.querySelectorAll("#faq details")].map(d => [norm(d.querySelector("summary").textContent), norm(d.querySelector("p").textContent)]);
        let ld = [];
        document.querySelectorAll('script[type="application/ld+json"]').forEach(s => {
          const j = JSON.parse(s.textContent);
          if (j["@type"] === "FAQPage") ld = j.mainEntity.map(q => [norm(q.name), norm(q.acceptedAnswer.text)]);
        });
        const form = document.getElementById("form-lead");
        const campo = form && form.querySelector('input[name="Origem"]');
        return { sw: document.documentElement.scrollWidth, faqOk: JSON.stringify(visivel) === JSON.stringify(ld), nFaq: ld.length,
                 formOrigem: form && form.getAttribute("data-origem"), campoOrigem: campo && campo.value };
      });
      const problemas = [];
      if (r.sw > largura) problemas.push(`rolagem horizontal (${r.sw}px)`);
      if (erros.length) problemas.push("console: " + erros.join(" | "));
      if (!r.faqOk) problemas.push("FAQ visível difere do JSON-LD");
      const m = p.match(/^\/(guias|operadoras|sistemas|blog)\/([^/]+)\/$/);
      if (m) {
        const origem = { guias: "guia_", operadoras: "operadora_", sistemas: "sistema_", blog: "blog_" }[m[1]] + m[2].replace(/-/g, "_");
        if (r.formOrigem !== origem || r.campoOrigem !== origem) problemas.push(`formulário com origem ${r.formOrigem}/${r.campoOrigem} (esperado ${origem})`);
        // GA4: o clique no CTA do topo precisa gerar click_cta com a origem do botão
        await pg.click(`.page-hero a[data-origem="topo_${origem}"]`);
        const ev = await pg.evaluate(() => (window.dataLayer || []).map(a => Array.from(a)).filter(a => a[0] === "event" && a[1] === "click_cta").map(a => a[2].origem));
        if (!ev.includes("topo_" + origem)) problemas.push("evento click_cta não disparou");
      }
      if (p === VENDA.url) {
        if (r.formOrigem !== VENDA.origem || r.campoOrigem !== VENDA.origem) problemas.push(`formulário com origem ${r.formOrigem}/${r.campoOrigem} (esperado ${VENDA.origem})`);
        await pg.click(`main a[data-origem="${VENDA.origem}"][href="#contato"]`);
        const ev = await pg.evaluate(() => (window.dataLayer || []).map(a => Array.from(a)).filter(a => a[0] === "event" && a[1] === "click_cta").map(a => a[2].origem));
        if (ev.join() !== VENDA.origem) problemas.push("click_cta: " + ev.join());
      }
      if (problemas.length) falhas++;
      console.log(`${problemas.length ? "ERR" : "OK "} ${largura}px ${p}  FAQ=${r.nFaq}${problemas.length ? "  " + problemas.join("; ") : ""}`);
      if (PRINTS) {
        fs.mkdirSync(PRINTS, { recursive: true });
        const nome = (p.replace(/\//g, "_").replace(/^_|_$/g, "") || "home") + `-${largura}.jpg`;
        await pg.screenshot({ path: path.join(PRINTS, nome), fullPage: true, type: "jpeg", quality: 70 });
      }
      await pg.close();
    }
    await ctx.close();
  }
  await navegador.close();
  srv.close();
  console.log(falhas ? `\n${falhas} falha(s)` : "\nTudo certo");
  process.exit(falhas ? 1 : 0);
})();
