// Script compartilhado da home e das paginas de servico.

// ----- Número do WhatsApp (TROCAR aqui) -----
// Formato internacional, só dígitos: 55 + DDD + número. Ex.: 5511999998888
var WHATSAPP = "5511918729780";
var WA_MSG = "Olá! Vim pelo site e gostaria de uma proposta de conciliação de cartões para a minha rede (postos ou varejo).";
var EMAIL = "contato@backupconciliacao.com.br";

// ----- De onde veio o contato -----
// A campanha é lida do endereço da página a cada carregamento: nada é gravado no
// aparelho (nem cookie, nem localStorage, nem sessionStorage). O valor vem de fora,
// então só passam letras, números, "_", "." e "-", até 60 caracteres.
var UTMS = ["utm_source", "utm_medium", "utm_campaign", "utm_content", "utm_term"];
var CAMPANHA = {};
var EH_TESTE = false; // ?teste=1: ensaio do dono (ver README)
(function(){
  if (!window.URLSearchParams) return;
  var p = new URLSearchParams(location.search);
  UTMS.forEach(function(k){
    var v = (p.get(k) || "").replace(/[^A-Za-z0-9_.-]/g, "").slice(0, 60);
    if (v) CAMPANHA[k] = v;
  });
  EH_TESTE = p.get("teste") === "1";
})();
var TEM_CAMPANHA = Object.keys(CAMPANHA).length > 0;

function origemDoLink(a){
  return a.getAttribute("data-origem") || (a.classList.contains("wa-float") ? "botao_flutuante" : "link");
}
// Referência no fim das mensagens prontas. O visitante lê este texto antes de enviar.
function referencia(origem){
  var c = CAMPANHA.utm_campaign;
  if (c && /teste|gratis|gratuito/i.test(c)) c = "campanha";
  return "(ref. " + origem + (c ? " · " + c : "") + ")";
}
function linkWhatsApp(texto, origem){
  return "https://wa.me/" + WHATSAPP + "?text=" + encodeURIComponent((EH_TESTE ? "[TESTE] " : "") + texto + " " + referencia(origem));
}
document.querySelectorAll("[data-wa]").forEach(function(a){ a.href = linkWhatsApp(WA_MSG, origemDoLink(a)); a.target = "_blank"; a.rel = "noopener"; });

// A campanha acompanha a pessoa pelos links internos. Nada além dos cinco utm_*
// é propagado (nem gclid, gbraid, wbraid, nem teste).
(function(){
  if (!TEM_CAMPANHA) return;
  var INTERNOS = 'a[href^="/"]:not([href^="//"])';
  function levar(a){
    var href = a.getAttribute("href"), i = href.indexOf("#");
    var ancora = i < 0 ? "" : href.slice(i), resto = i < 0 ? href : href.slice(0, i);
    var j = resto.indexOf("?"), tem = new URLSearchParams(j < 0 ? "" : resto.slice(j + 1));
    var novos = UTMS.filter(function(k){ return CAMPANHA[k] && !tem.has(k); }).map(function(k){ return k + "=" + CAMPANHA[k]; });
    if (novos.length) a.setAttribute("href", resto + (j < 0 ? "?" : "&") + novos.join("&") + ancora);
  }
  document.querySelectorAll(INTERNOS).forEach(levar);
  // Links criados depois (monitor.js): reescritos no clique, antes da navegação.
  // "auxclick" é o clique do botão do meio, que abre em outra aba.
  ["click", "auxclick"].forEach(function(tipo){
    document.addEventListener(tipo, function(ev){
      var a = ev.target.closest ? ev.target.closest(INTERNOS) : null;
      if (a) levar(a);
    }, true);
  });
})();

// Ano no rodapé
var ano = document.getElementById("ano");
if (ano) ano.textContent = new Date().getFullYear();

// ----- Medição de audiência só depois do aceite (LGPD; Guia de Cookies da ANPD) -----
// O Google Analytics 4 e o Metricool gravam cookies e identificadores que não são
// necessários para o site funcionar. Por isso nada deles carrega antes de a pessoa
// aceitar: os dois scripts saíram do <head> das páginas e só entram por aqui.
// "Recusar" tem o mesmo destaque de "Aceitar", e a escolha pode ser mudada a
// qualquer momento em "Preferências de cookies", no rodapé. A escolha fica só no
// navegador (localStorage "bc_cookies": aceitou ou recusou, e quando), sem
// identificar ninguém, e é perguntada de novo depois de 1 ano.
var GA_ID = "G-WR2TJLGTL4";
var METRICOOL_HASH = "495b648fc48a73d94cfd1a8396a95478";
(function(){
  var CHAVE = "bc_cookies", VALIDADE_DIAS = 365, ligado = false, faixa = null;

  function ler(){
    try {
      var e = JSON.parse(localStorage.getItem(CHAVE) || "null");
      if (!e || (e.escolha !== "aceito" && e.escolha !== "recusado")) return null;
      if (Date.now() - e.em > VALIDADE_DIAS * 864e5) return null;
      return e.escolha;
    } catch (_) { return null; }
  }
  function gravar(escolha){
    try { localStorage.setItem(CHAVE, JSON.stringify({ escolha: escolha, em: Date.now() })); } catch (_) {}
  }

  function ligarMedicao(){
    if (ligado) return;
    ligado = true;
    window.dataLayer = window.dataLayer || [];
    // O GA exige o objeto "arguments" na fila, não um array.
    window.gtag = function(){ window.dataLayer.push(arguments); };
    window.gtag("js", new Date());
    window.gtag("config", GA_ID);
    var g = document.createElement("script");
    g.async = true;
    g.src = "https://www.googletagmanager.com/gtag/js?id=" + GA_ID;
    document.head.appendChild(g);
    var m = document.createElement("script");
    m.async = true;
    m.src = "https://tracker.metricool.com/resources/be.js";
    m.onload = function(){ if (window.beTracker) window.beTracker.t({ hash: METRICOOL_HASH }); };
    document.head.appendChild(m);
  }

  // Apaga os cookies do Google Analytics deste site (_ga, _ga_<id>, _gid, _gat).
  function apagarCookiesDeMedicao(){
    var partes = location.hostname.split("."), dominios = [""];
    for (var i = 0; i < partes.length - 1; i++) dominios.push("." + partes.slice(i).join("."));
    document.cookie.split(";").forEach(function(c){
      var nome = c.split("=")[0].trim();
      if (!/^(_ga|_gid|_gat)/.test(nome)) return;
      dominios.forEach(function(d){
        document.cookie = nome + "=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/" + (d ? "; domain=" + d : "");
      });
    });
  }

  function fechar(){ if (faixa) faixa.hidden = true; }
  function abrir(){
    if (!faixa) {
      faixa = document.createElement("div");
      faixa.className = "ck";
      faixa.setAttribute("role", "region");
      faixa.setAttribute("aria-label", "Aviso de cookies");
      faixa.innerHTML =
        '<p class="ck-txt">Este site usa ferramentas de medição de audiência (Google Analytics e Metricool), ' +
        'que gravam cookies e identificadores no seu navegador. Elas só são ativadas se você aceitar. ' +
        '<a href="/privacidade/">Política de privacidade</a></p>' +
        '<div class="ck-botoes">' +
          '<button type="button" class="ck-btn" data-ck="recusado">Recusar</button>' +
          '<button type="button" class="ck-btn" data-ck="aceito">Aceitar</button>' +
        '</div>';
      faixa.addEventListener("click", function(ev){
        var b = ev.target.closest ? ev.target.closest("[data-ck]") : null;
        if (b) escolher(b.getAttribute("data-ck"));
      });
      // Primeiro elemento da página: quem navega por teclado chega nele antes do menu.
      document.body.insertBefore(faixa, document.body.firstChild);
    }
    faixa.hidden = false;
  }
  function escolher(escolha){
    gravar(escolha);
    fechar();
    if (escolha === "aceito") { ligarMedicao(); return; }
    apagarCookiesDeMedicao();
    // Quem tinha aceitado e agora recusa: recarrega para tirar os scripts já ativos.
    if (ligado) location.reload();
  }

  // "Preferências de cookies" no rodapé de todas as páginas: reabre o aviso.
  var copy = document.querySelector("footer .copy");
  if (copy) {
    var pref = document.createElement("button");
    pref.type = "button";
    pref.className = "ck-pref";
    pref.textContent = "Preferências de cookies";
    pref.addEventListener("click", function(){
      abrir();
      var b = faixa.querySelector("[data-ck]");
      if (b) b.focus();
    });
    copy.appendChild(document.createTextNode(" · "));
    copy.appendChild(pref);
  }

  var escolha = ler();
  if (escolha === "aceito") ligarMedicao();
  else {
    // Sem aceite não fica cookie de medição: limpa os gravados antes de este
    // aviso existir e os de uma escolha que venceu.
    apagarCookiesDeMedicao();
    if (!escolha) abrir();
  }
})();

// Menu mobile
var t = document.getElementById("toggle"), n = document.getElementById("nav");
if (t && n) {
  t.addEventListener("click", function(){ n.classList.toggle("open"); });
  n.querySelectorAll("a").forEach(function(a){ a.addEventListener("click", function(){ n.classList.remove("open"); }); });
}

// Calculadora da rede (home e /preco/): preço cheio por empresa × CNPJs.
// Os preços são os de /preco/ — mudar lá = mudar aqui.
(function(){
  var campo = document.getElementById("pr-cnpjs");
  if (!campo) return;
  var PRECO = { v1: 150, v2: 100, v3: 250 };
  var saida = { v1: document.getElementById("pr-v1"), v2: document.getElementById("pr-v2"), v3: document.getElementById("pr-v3") };
  function moeda(v){ return "R$ " + v.toLocaleString("pt-BR", { minimumFractionDigits: 0, maximumFractionDigits: 0 }); }
  function calcular(){
    // Campo vazio ou inválido não zera a tela: mantém 1 como piso.
    var q = parseInt(campo.value, 10);
    if (!isFinite(q) || q < 1) q = 1;
    if (q > 999) q = 999;
    saida.v1.textContent = moeda(q * PRECO.v1);
    saida.v2.textContent = moeda(q * PRECO.v2);
    saida.v3.textContent = moeda(q * PRECO.v3);
  }
  campo.addEventListener("input", calcular);
  campo.addEventListener("change", calcular);
  calcular();
})();

// Formulário de contato. Dois caminhos, escolhidos por FORM_SERVICO_ATIVO:
//   false: o envio abre o WhatsApp da empresa com os dados, no próprio toque da pessoa;
//   true:  o envio vai por fetch ao FormSubmit (e-mail para contato@); demora ou falha
//          oferecem o WhatsApp e o e-mail com os mesmos dados. Ninguém perde o que digitou.
// Sem JavaScript o form posta direto e o FormSubmit devolve para ?enviado=1.
//
// PRIVACIDADE: o Google Analytics registra o endereço de todo clique em link de saída.
// Por isso o que a pessoa digitou nunca fica em href nem em src, e nunca vai ao
// dataLayer: quem abre WhatsApp ou e-mail com dado digitado é <button>, por código.
(function(){
  var FORM_ENDPOINT = "https://formsubmit.co/ajax/" + EMAIL;
  // false = o envio abre direto o WhatsApp com os dados (serviço de formulário sem entrega
  // provada). Trocar para true só depois de um envio com ?teste=1 chegar na caixa do dono.
  // Trocar de serviço exige mudar também o `action` dos formulários, os campos ocultos
  // próprios do serviço, o nome dele em /privacidade/ e o aviso do rodapé de todas as páginas.
  var FORM_SERVICO_ATIVO = false;
  var DEMORA_MS = 3000, LIMITE_MS = 20000;

  var f = document.getElementById("form-lead"), msg = document.getElementById("form-msg");
  if (!f || !msg) return;
  var btn = f.querySelector("button[type=submit]"), BTN_TEXTO = btn.textContent;
  var ORIGEM = f.getAttribute("data-origem") || "form", BASE = ORIGEM.replace(/^form_/, "");
  var CAMPOS = [["Nome", "Nome"], ["Rede", "Rede ou empresa"], ["CNPJs", "Postos (CNPJs)"], ["WhatsApp", "WhatsApp"]];
  var RECEBIDO = "Recebido! Retornamos pelo WhatsApp informado.";
  var guardado = {};   // último envio, só na memória da página
  var pendentes = [];  // envios ao serviço ainda sem resposta
  var ultimaAbertura = 0; // hora da última abertura do WhatsApp com dados (contra toque duplo)

  if (EH_TESTE) {
    var assunto = f.querySelector('input[name="_subject"]');
    if (assunto) assunto.value = "[TESTE] " + assunto.value;
  }

  function evento(nome, dados){
    if (EH_TESTE || typeof gtag !== "function") return;
    dados.page_path = location.pathname;
    gtag("event", nome, dados);
  }

  // Monta o aviso com nós (nunca innerHTML): texto e, abaixo, os botões ou o link.
  function aviso(cls, texto, acoes){
    var tinhaFoco = msg.contains(document.activeElement);
    msg.className = "cta-msg " + cls;
    msg.textContent = "";
    var t = document.createElement("span");
    t.className = "cta-msg-txt";
    t.textContent = texto;
    msg.appendChild(t);
    (acoes || []).forEach(function(a){ msg.appendChild(document.createTextNode(" ")); msg.appendChild(a); });
    msg.hidden = false;
    // O bloco foi trocado com o foco dentro dele: devolve o foco à primeira ação nova.
    if (tinhaFoco && acoes && acoes[0]) acoes[0].focus({ preventScroll: true });
  }
  // Traz o bloco para a tela se ele nasceu atrás do aviso de cookies ou abaixo da tela.
  function mostrarBloco(){
    var faixa = document.querySelector(".ck");
    var limite = faixa && !faixa.hidden ? faixa.getBoundingClientRect().top : window.innerHeight;
    if (msg.getBoundingClientRect().bottom > limite) msg.scrollIntoView({ block: "center" });
  }
  function botao(texto, cls, aoClicar){
    var b = document.createElement("button");
    b.type = "button";
    b.className = "btn " + cls;
    b.textContent = texto;
    b.addEventListener("click", aoClicar);
    return b;
  }

  // Lê o que está no formulário agora (a pessoa pode ter corrigido um campo depois de
  // enviar); campo apagado volta ao valor do último envio.
  function mensagem(){
    return "Olá! Quero usar e pagar após 30 dias. Meus dados: " + CAMPOS.map(function(c){
      return c[1] + ": " + (f.elements[c[0]].value.trim() || guardado[c[0]] || "");
    }).join("; ") + ".";
  }
  // Com "noopener" o window.open devolve sempre null, e o código não saberia quando a janela
  // não abriu (acontece em navegador interno de aplicativo). Por isso abre sem a opção, corta
  // o vínculo com esta página logo em seguida e, se a janela não abriu, leva a própria aba.
  //
  // Toque duplo: devolve false, sem abrir, se a abertura anterior foi há menos de 1,5 s. O
  // segundo toque pode ser outro envio, o mesmo botão do aviso ou o botão que o aviso acabou
  // de pôr debaixo do dedo (a página rola para mostrá-lo).
  function abrirWhatsApp(origem){
    var agora = Date.now(), desde = agora - ultimaAbertura;
    if (desde >= 0 && desde < 1500) return false;
    ultimaAbertura = agora;
    var url = linkWhatsApp(mensagem(), origem);
    var w = window.open(url, "_blank");
    if (w) { try { w.opener = null; } catch (_) {} }
    else { location.href = url; }
    evento("lead_whatsapp", { origem: origem });
    return true;
  }
  function acoesComDados(textoWhatsApp, origem){
    return [
      botao(textoWhatsApp, "btn-primary", function(){ abrirWhatsApp(origem); }),
      botao("ou envie por e-mail", "btn-ghost", function(ev){
        abrirEmail({ para: EMAIL, assunto: (EH_TESTE ? "[TESTE] " : "") + "Quero usar e pagar após 30 dias", corpo: mensagem(), origem: origem, foco: ev.currentTarget, digitado: true });
      })
    ];
  }

  function prender(sim){
    btn.disabled = sim;
    btn.textContent = sim ? "Enviando…" : BTN_TEXTO;
    if (sim) btn.setAttribute("aria-busy", "true"); else btn.removeAttribute("aria-busy");
  }
  function encerrar(e){
    e.encerrado = true;
    clearTimeout(e.demora);
    clearTimeout(e.limite);
    pendentes = pendentes.filter(function(x){ return x !== e; });
  }
  function sucesso(e){
    if (e.encerrado) return;
    // Encerra também um segundo envio feito por cima deste: é o mesmo contato.
    pendentes.slice().forEach(encerrar);
    prender(false);
    var a = document.createElement("a");
    a.href = linkWhatsApp(WA_MSG, "pos_envio_" + BASE);
    a.target = "_blank";
    a.rel = "noopener";
    a.setAttribute("data-origem", "pos_envio_" + BASE);
    a.textContent = "Quer adiantar? Fale agora pelo WhatsApp";
    aviso("ok", RECEBIDO, [a]);
    mostrarBloco();
    f.reset();
    guardado = {};
    evento("generate_lead", { origem: ORIGEM });
  }
  function falha(e, motivo){
    if (e.encerrado) return;
    if (motivo === "tempo_esgotado") e.esgotado = true; // segue na fila: o sucesso ainda pode chegar
    else {
      var tardia = e.esgotado;
      encerrar(e);
      if (tardia) return;
    }
    prender(false);
    aviso("erro", "Não conseguimos registrar pelo formulário agora. Seus dados não foram perdidos: envie pelo WhatsApp.",
      acoesComDados("Enviar meus dados pelo WhatsApp", "reserva_" + BASE));
    mostrarBloco();
    evento("form_erro", { origem: ORIGEM, motivo: motivo });
  }

  function enviarPeloServico(){
    var dados = {}, e = {};
    new FormData(f).forEach(function(v, k){ dados[k] = v; });
    dados.Pagina = location.pathname;
    dados.Campanha = UTMS.map(function(k){ return CAMPANHA[k]; }).filter(Boolean).join(" / ");
    prender(true);
    msg.hidden = true;
    pendentes.push(e);
    e.demora = setTimeout(function(){
      aviso("espera", "Está demorando. Para não esperar, envie agora pelo WhatsApp:",
        acoesComDados("Enviar meus dados pelo WhatsApp", "reserva_" + BASE));
      mostrarBloco();
    }, DEMORA_MS);
    e.limite = setTimeout(function(){ falha(e, "tempo_esgotado"); }, LIMITE_MS);
    fetch(FORM_ENDPOINT, {
      method: "POST",
      headers: { "Content-Type": "application/json", "Accept": "application/json" },
      body: JSON.stringify(dados)
    }).then(function(r){
      if (!r.ok) { falha(e, "http_" + r.status); return; }
      return r.json().then(function(j){
        // Antes da ativação (1º envio) o FormSubmit responde 200 com success "false".
        if (j && String(j.success) === "true") sucesso(e); else falha(e, "recusado");
      }, function(erro){
        // Corpo que não é JSON é recusa; corpo que não terminou de chegar é rede.
        falha(e, erro instanceof SyntaxError ? "recusado" : "rede");
      });
    }, function(){ falha(e, "rede"); });
  }

  if (/[?&]enviado=1/.test(location.search)) aviso("ok", RECEBIDO);

  f.addEventListener("submit", function(ev){
    var peloServico = FORM_SERVICO_ATIVO || EH_TESTE;
    if (peloServico && (!window.fetch || !window.FormData)) return; // segue o POST tradicional
    ev.preventDefault();
    // Texto e telefone: apara as pontas. "required" aceita só espaços; aparado, o campo fica
    // vazio e o navegador acusa. No campo numérico não se escreve: com digitação inválida o
    // `value` vem vazio, e escrever nele apagaria o que a pessoa digitou.
    CAMPOS.forEach(function(c){
      var el = f.elements[c[0]], v = el.value.trim();
      if (el.type !== "number" && v !== el.value) el.value = v;
    });
    if (!f.reportValidity()) return;
    CAMPOS.forEach(function(c){ guardado[c[0]] = f.elements[c[0]].value.trim(); });
    if (peloServico) { enviarPeloServico(); return; }
    // Sem espera: é o gesto da pessoa, e por isso o navegador não bloqueia a janela.
    // Segundo envio de um toque duplo: nada abre e o aviso fica como está. O preventDefault
    // já foi chamado lá em cima, então o formulário nunca segue para o `action`.
    if (!abrirWhatsApp("form_" + BASE)) return;
    aviso("ok", "Abrimos o WhatsApp com os seus dados. É só tocar em Enviar.",
      acoesComDados("Abrir o WhatsApp de novo", "form_" + BASE));
    mostrarBloco();
  });
})();

// Botões "Enviar e-mail": o mailto: puro só funciona se o computador tiver um
// app de e-mail padrão configurado — quem usa Gmail/Outlook no navegador clica
// e nada acontece. Em vez de depender disso, abre uma janela com Gmail, Outlook,
// app de e-mail e "copiar endereço", já com destinatário, assunto e texto.
//
// abrirEmail({ para, assunto, corpo, origem, foco, digitado }): `foco` é o elemento que
// recebe o foco ao fechar. Com `digitado: true` o corpo leva dado da pessoa, e nenhuma
// opção pode ter href (ver PRIVACIDADE no bloco do formulário): são botões, e o endereço
// só é montado no clique.
var abrirEmail = (function(){
  var caixa = null, atual = null;
  var OPCOES = [
    ["gmail", "Abrir no Gmail", "btn-primary"],
    ["outlook", "Abrir no Outlook", "btn-ghost"],
    ["app", "Usar o app de e-mail", "btn-ghost"],
    ["copiar", "Copiar endereço", "btn-ghost"]
  ];
  function partes(href){
    var resto = href.slice(7), i = resto.indexOf("?");
    var p = new URLSearchParams(i < 0 ? "" : resto.slice(i + 1));
    return { para: decodeURIComponent(i < 0 ? resto : resto.slice(0, i)), assunto: p.get("subject") || "", corpo: p.get("body") || "" };
  }
  function endereco(opcao, m){
    var q = encodeURIComponent, corpo = (m.corpo ? m.corpo + " " : "") + referencia(m.origem);
    if (opcao === "gmail") return "https://mail.google.com/mail/?view=cm&fs=1&to=" + q(m.para) + "&su=" + q(m.assunto) + "&body=" + q(corpo);
    if (opcao === "outlook") return "https://outlook.live.com/mail/0/deeplink/compose?to=" + q(m.para) + "&subject=" + q(m.assunto) + "&body=" + q(corpo);
    return "mailto:" + m.para + "?" + (m.assunto ? "subject=" + q(m.assunto) + "&" : "") + "body=" + q(corpo);
  }
  function montar(){
    caixa = document.createElement("div");
    caixa.className = "em-fundo";
    caixa.hidden = true;
    caixa.innerHTML =
      '<div class="em-caixa" role="dialog" aria-modal="true" aria-labelledby="em-titulo">' +
        '<button type="button" class="em-fechar" aria-label="Fechar">×</button>' +
        '<h3 id="em-titulo">Enviar e-mail</h3>' +
        '<p class="em-para">Para: <b></b></p>' +
        '<div class="em-opcoes"></div>' +
      '</div>';
    document.body.appendChild(caixa);
    caixa.addEventListener("click", function(ev){
      if (ev.target === caixa || ev.target.closest(".em-fechar")) { fechar(); return; }
      var op = ev.target.closest("[data-em]");
      if (!op) return;
      var opcao = op.getAttribute("data-em");
      if (typeof gtag === "function") gtag("event", "click_email_opcao", { opcao: opcao, origem: atual.origem, page_path: location.pathname, transport_type: "beacon" });
      if (opcao === "copiar") { ev.preventDefault(); copiar(op); return; }
      if (atual.digitado) {
        if (opcao === "app") location.href = endereco(opcao, atual);
        else window.open(endereco(opcao, atual), "_blank", "noopener");
      }
      setTimeout(fechar, 0);
    });
    document.addEventListener("keydown", function(ev){ if (ev.key === "Escape" && !caixa.hidden) fechar(); });
  }
  function copiar(botao){
    var email = atual.para;
    function feito(){ botao.textContent = "Endereço copiado!"; }
    if (navigator.clipboard && window.isSecureContext) { navigator.clipboard.writeText(email).then(feito, function(){ selecionar(); }); }
    else selecionar();
    function selecionar(){
      var r = document.createRange(), s = window.getSelection();
      r.selectNodeContents(caixa.querySelector(".em-para b"));
      s.removeAllRanges(); s.addRange(r);
      botao.textContent = "Selecionado: tecle Ctrl+C";
    }
  }
  function abrir(m){
    if (!caixa) montar();
    atual = m;
    caixa.querySelector(".em-para b").textContent = m.para;
    var lista = caixa.querySelector(".em-opcoes");
    lista.textContent = "";
    OPCOES.forEach(function(o){
      var link = o[0] !== "copiar" && !m.digitado, el = document.createElement(link ? "a" : "button");
      el.className = "btn " + o[2];
      el.setAttribute("data-em", o[0]);
      el.textContent = o[1];
      if (!link) el.type = "button";
      else {
        el.href = endereco(o[0], m);
        if (o[0] !== "app") { el.target = "_blank"; el.rel = "noopener"; }
      }
      lista.appendChild(el);
    });
    caixa.hidden = false;
    lista.firstChild.focus();
  }
  function fechar(){ caixa.hidden = true; if (atual && atual.foco) atual.foco.focus(); }
  document.addEventListener("click", function(ev){
    var a = ev.target.closest ? ev.target.closest('a[href^="mailto:"]') : null;
    if (!a || (caixa && caixa.contains(a))) return;
    ev.preventDefault();
    var m = partes(a.getAttribute("href"));
    m.origem = origemDoLink(a);
    m.foco = a;
    abrir(m);
  });
  return abrir;
})();

// Eventos GA4 de contato. Delegado no document porque os links do WhatsApp
// recebem o href só depois do carregamento (bloco acima).
document.addEventListener("click", function(ev){
  if (typeof gtag !== "function") return;
  var a = ev.target.closest ? ev.target.closest("a[href]") : null;
  if (!a) return;
  var href = a.getAttribute("href") || "";
  var origem = origemDoLink(a);
  if (href.indexOf("https://wa.me/") === 0) {
    gtag("event", "click_whatsapp", { link_url: "https://wa.me/" + WHATSAPP, origem: origem, page_path: location.pathname, transport_type: "beacon" });
  } else if (href.indexOf("mailto:") === 0) {
    gtag("event", "click_email", { link_url: href.split("?")[0], origem: origem, page_path: location.pathname, transport_type: "beacon" });
  } else if (a.hasAttribute("data-origem")) {
    // Demais CTAs com origem (ex.: "Use e pague após 30 dias" no topo de guias e
    // operadoras, data-origem="topo_guia_<slug>"): mede o clique por página.
    gtag("event", "click_cta", { link_url: href, origem: origem, page_path: location.pathname, transport_type: "beacon" });
  }
});
