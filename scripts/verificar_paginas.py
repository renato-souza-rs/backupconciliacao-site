#!/usr/bin/env python3
"""Verifica as páginas do site antes do merge (só biblioteca padrão).

Em todas as páginas:
  - nenhum rastreador (Google Analytics, Metricool) direto no HTML: a medição só entra
    pelo site.js, depois do aceite no aviso de cookies;
  - todo JSON-LD é JSON válido;
  - o FAQ visível (#faq: <summary> e <p>) é IDÊNTICO ao JSON-LD FAQPage;
  - title, meta description, og:description e twitter:description seguem o padrão de texto sobre a coleta
    (só "coleta ativa para garantir a entrega");
  - o formulário #form-lead tem o campo oculto Origem igual ao seu data-origem.
Nos guias (/guias/<slug>/):
  - title <= 60 e meta description <= 155 caracteres;
  - JSON-LD Article + BreadcrumbList + FAQPage, com 4 perguntas;
  - parágrafo-resposta no topo, 1 tabela ou lista numerada;
  - 900 a 1.400 palavras de conteúdo (resposta + artigo + FAQ);
  - links para /preco/, /conciliacao-3-way-postos/ e mais 2 guias;
  - formulário e botões do CTA final com data-origem="guia_<slug>";
  - presença no sitemap.xml e no llms.txt; nenhum emoji.
No blog (/blog/<slug>/, criado por scripts/novo_artigo.py): as mesmas regras, com 500 a 1.100
  palavras, data-origem="blog_<slug>" e sem exigir tabela ou lista numerada.
Nas operadoras (/operadoras/<slug>/) e nos sistemas (/sistemas/<slug>/): as mesmas
  regras, com JSON-LD Service no lugar de Article, data-origem="operadora_<slug>" ou
  "sistema_<slug>", links para 2 guias e sem faixa de palavras.
Na página de venda (/conciliacao-de-cartoes-para-postos/): title com a frase da busca,
  canonical, JSON-LD Service com as três ofertas, BreadcrumbList e FAQPage, origem dos
  botões, palavras vetadas, nada carregado de fora, imagens com medida e semelhança de no
  máximo 60% com /conciliacao-3-way-postos/ e com a home.
Em todas as páginas, também: nenhum link interno ("/...") quebrado.
Na home e no /sobre/: JSON-LD SoftwareApplication com o preço publicado e sem nota.
O sitemap.xml com lastmod mais de 7 dias atrás da última mudança da página só gera aviso.
O llms-full.txt precisa estar igual ao que scripts/gerar_llms_full.py gera.
Entre as operadoras e entre os sistemas: semelhança do texto do <main> (nome da operadora trocado
  por X, difflib.SequenceMatcher por palavras) de no máximo 60% entre duas páginas.

Uso: python3 scripts/verificar_paginas.py   (sai com código 1 se algo falhar)
"""
import glob, html, json, os, re, sys
from html.parser import HTMLParser

RAIZ = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SITE = "https://backupconciliacao.com.br"
# Rastreadores que só podem carregar depois do aceite no aviso de cookies (site.js).
RASTREADORES = ("googletagmanager.com", "google-analytics.com", "gtag(", "tracker.metricool.com", "beTracker")
# Razão social e CNPJ de quem opera o site (os mesmos dos Termos de Uso do portal do cliente).
IDENTIFICACAO = ("42.183.883 RENATO DE AGUIAR SOUZA", "CNPJ 42.183.883/0001-62")
# Padrão de texto do dono (26/12/2026): sobre a coleta, o site diz só "coleta ativa para garantir a entrega".
# As expressões abaixo ficam fora do padrão. Texto sobre o que o PRÓPRIO POSTO faz é permitido.
QUEM_COLETA = re.compile(r"\brob[ôo]s?\b|\bRPAs?\b|\bplataforma\b|\bautoma[çc][ãa]o\b|\bnós\b|\bnoss[oa]s?\b",
                         re.I)
ACESSO_PORTAL = re.compile(r"\bportal\b|\bportais\b|\blogin\b|\bsenhas?\b|c[óo]digos? de verifica|captcha|"
                           r"\bOTP\b|\b2FA\b", re.I)
SEMPRE_PROIBIDO = re.compile(r"c[óo]digos? de verifica|do portal ao centavo|entrar em cada portal|\brob[ôo]s?\b|\bRPAs?\b|"
                             r"auto-?import|consulta(?:m|mos)? e baixa|extra[çc][ãa]o (?:autom[áa]tica|d[oea]s? relat)|"
                             r"\bbaixamos\b|\bextra[íi]mos\b|\brepescagem\b", re.I)


def frases_que_insinuam_acesso(texto):
    """Frases do texto visível fora do padrão de texto sobre a coleta."""
    texto = re.sub(r"\s+", " ", texto)
    for frase in re.split(r"(?<=[.!?;])\s+", texto):
        if SEMPRE_PROIBIDO.search(frase) or (QUEM_COLETA.search(frase) and ACESSO_PORTAL.search(frase)):
            yield frase.strip()
EMOJI = re.compile("[\U0001F300-\U0001FAFF\u2705\u274C\u26A0\u2B50]")  # pictogramas; o ☰ do menu não conta


def norm(s):
    return re.sub(r"\s+", " ", html.unescape(s)).strip()


class Leitor(HTMLParser):
    """Extrai JSON-LD, FAQ visível, links, data-origem e o texto do conteúdo."""

    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.jsonld, self.faq, self.links, self.origens = [], [], [], []
        self.title = self.desc = ""
        self.tem_resposta = self.tem_tabela = self.tem_ol = False
        self.form_origem = None
        self.tem_form = False
        self.campos_origem = []   # valor de cada <input type=hidden name=Origem> do #form-lead
        self.texto_conteudo = []
        self.texto_main = []      # todo o texto do <main> (semelhança entre páginas)
        self.nome_atual = ""     # último item da trilha (aria-current), ex.: nome da operadora
        self._em_atual = False
        self._pilha = []          # tags abertas (para saber se estamos no #faq / .artigo)
        self._script = None
        self._em_title = False
        self._faq_campo = None    # "q" ou "a"
        self._em_rel = 0

    def _dentro(self, cond):
        return any(cond(t, a) for t, a in self._pilha)

    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        if tag == "li" and a.get("aria-current") == "page":
            self._em_atual = True
        classes = (a.get("class") or "").split()
        if tag not in ("meta", "link", "input", "img", "br", "hr"):
            self._pilha.append((tag, a))
        if tag == "script" and a.get("type") == "application/ld+json":
            self._script = []
        elif tag == "title":
            self._em_title = True
        elif tag == "meta" and a.get("name") == "description":
            self.desc = a.get("content", "")
        elif tag == "a" and a.get("href"):
            self.links.append(a["href"])
        if "data-origem" in a:
            self.origens.append((tag, a["data-origem"]))
        if tag == "form" and a.get("id") == "form-lead":
            self.tem_form = True
            self.form_origem = a.get("data-origem")
        if (tag == "input" and a.get("type") == "hidden" and a.get("name") == "Origem"
                and self._dentro(lambda t, x: t == "form" and x.get("id") == "form-lead")):
            self.campos_origem.append(a.get("value"))
        if "resposta" in classes:
            self.tem_resposta = True
        if "relacionado" in classes:
            self._em_rel += 1
        if self._dentro(lambda t, x: "artigo" in (x.get("class") or "").split()):
            if tag == "table":
                self.tem_tabela = True
            if tag == "ol":
                self.tem_ol = True
        if self._dentro(lambda t, x: x.get("id") == "faq"):
            if tag == "summary":
                self.faq.append(["", ""])
                self._faq_campo = "q"
            elif tag == "p" and self._dentro(lambda t, x: t == "details"):
                self._faq_campo = "a"

    def handle_endtag(self, tag):
        if tag == "script" and self._script is not None:
            self.jsonld.append("".join(self._script))
            self._script = None
        if tag == "title":
            self._em_title = False
        if tag == "li":
            self._em_atual = False
        if tag in ("summary", "p"):
            self._faq_campo = None
        # fecha até a tag correspondente (HTML tolerante)
        for i in range(len(self._pilha) - 1, -1, -1):
            if self._pilha[i][0] == tag:
                fechada = self._pilha[i][1]
                if "relacionado" in (fechada.get("class") or "").split():
                    self._em_rel -= 1
                del self._pilha[i:]
                break

    def handle_data(self, d):
        if self._script is not None:
            self._script.append(d)
            return
        if self._em_atual:
            self.nome_atual += d
        if self._dentro(lambda t, x: t == "main"):
            self.texto_main.append(d)
        if self._em_title:
            self.title += d
        if self._faq_campo == "q":
            self.faq[-1][0] += d
        elif self._faq_campo == "a":
            self.faq[-1][1] += d
        artigo = self._dentro(lambda t, x: "artigo" in (x.get("class") or "").split())
        faq = self._dentro(lambda t, x: x.get("id") == "faq") and self._dentro(lambda t, x: t == "details")
        if (artigo and not self._em_rel) or faq:
            self.texto_conteudo.append(d)


def tipos(objs):
    out = {}
    for o in objs:
        for item in (o if isinstance(o, list) else [o]):
            out[item.get("@type")] = item
    return out


# ----- Página de venda -----
VENDA = "conciliacao-de-cartoes-para-postos"
VENDA_ORIGEM = "lp_cartoes_postos"
VENDA_PRECOS = [100.0, 150.0, 250.0]
# Expressões que não podem aparecer no texto da página de venda (docs/marketing/README.md).
VETADO = re.compile(r"\bgr[áa]tis\b|\bgratuit[oa]s?\b|\btestes?\b|\btrial\b|\bfree\b|sem cobran[çc]a|sem custo|"
                    r"sem multa|sem prazo m[íi]nimo|sem taxa escondida|primeira cobran[çc]a|\badquirentes?\b", re.I)


def verificar_venda(rel, bruto, p, t, n_faq, texto, sitemap, llms, erros):
    """Regras próprias da página de venda: não é guia nem operadora."""
    url, falhas = f"{SITE}/{VENDA}/", []
    titulo, desc = norm(p.title), norm(p.desc)
    if len(titulo) > 60 or "Conciliação de cartões para postos" not in titulo:
        falhas.append(f"title com {len(titulo)} caracteres ou sem \"Conciliação de cartões para postos\": {titulo!r}")
    if not 0 < len(desc) <= 155:
        falhas.append(f"description com {len(desc)} caracteres (1 a 155)")
    if f'<link rel="canonical" href="{url}">' not in bruto:
        falhas.append("canonical diferente da própria URL")
    for tipo in ("Service", "BreadcrumbList", "FAQPage"):
        if tipo not in t:
            falhas.append(f"sem JSON-LD {tipo}")
    ofertas = [o.get("priceSpecification", {}) for o in t.get("Service", {}).get("offers", [])]
    if sorted(float(o.get("price", 0)) for o in ofertas) != VENDA_PRECOS or any(
            o.get("@type") != "UnitPriceSpecification" or o.get("priceCurrency") != "BRL"
            or o.get("unitText") != "por empresa (CNPJ) por mês" for o in ofertas):
        falhas.append(f"ofertas do Service fora do esperado: {ofertas}")
    if n_faq != 4:
        falhas.append(f"FAQ com {n_faq} perguntas (esperado 4)")
    if p.form_origem != VENDA_ORIGEM or p.campos_origem != [VENDA_ORIGEM]:
        falhas.append(f"formulário com origem {p.form_origem!r}/{p.campos_origem} (esperado {VENDA_ORIGEM!r})")
    com_origem = [o for _, o in p.origens if o == VENDA_ORIGEM]
    if len(com_origem) < 3:
        falhas.append(f"{len(com_origem)} elementos com data-origem={VENDA_ORIGEM!r} (mínimo 3)")
    for link in ("/preco/", "/conciliacao-3-way-postos/"):
        if link not in re.findall(r'href="([^"]+)"', bruto[bruto.find("<main"):bruto.find("</main>")]):
            falhas.append(f"sem link para {link} no conteúdo")
    for nome, conteudo in (("sitemap.xml", sitemap), ("llms.txt", llms)):
        if url not in conteudo:
            falhas.append(f"fora do {nome}")
    if EMOJI.search(bruto):
        falhas.append("contém emoji")
    # title, descrições e JSON-LD também são texto que alguém lê
    metas = re.findall(r'<meta (?:name|property)="[^"]*(?:title|description)" content="([^"]*)"', bruto)
    for achado in VETADO.finditer("\n".join([texto, titulo, *metas])):
        falhas.append(f"expressão vetada: {achado.group(0)!r}")
    if re.search(r'\bsrc="(?:https?:)?//|<link rel="stylesheet" href="(?:https?:)?//', bruto):
        falhas.append("carrega arquivo de fora do site")
    for img in re.findall(r"<img\b[^>]*>", bruto):
        if not (re.search(r'\bwidth="\d+"', img) and re.search(r'\bheight="\d+"', img)):
            falhas.append(f"imagem sem largura e altura: {img}")
    if falhas:
        erros.extend(f"{rel}: {f}" for f in falhas)
    else:
        print(f"OK  {rel}: title {len(titulo)}, description {len(desc)}, {len(com_origem)} elementos com a origem")


def semelhanca_venda(erros):
    """A página de venda precisa ter texto próprio: compara com a 3-way e com a home."""
    from difflib import SequenceMatcher
    caminho = os.path.join(RAIZ, VENDA, "index.html")
    if not os.path.exists(caminho):
        erros.append(f"{VENDA}/index.html: a página de venda não existe")
        return
    # Na home o <main> é só a primeira dobra: vale tudo entre o cabeçalho e o rodapé.
    home = open(os.path.join(RAIZ, "index.html"), encoding="utf-8").read()
    home = home[home.index("</header>") + len("</header>"):home.index("<footer>")]
    home = norm(re.sub(r"<[^>]+>", " ", re.sub(r"<!--[\s\S]*?-->|<script[\s\S]*?</script>", " ", home))).split()
    nova = palavras_main(caminho)
    print()
    for nome, outra in (("/conciliacao-3-way-postos/", palavras_main(os.path.join(RAIZ, "conciliacao-3-way-postos", "index.html"))),
                        ("home", home)):
        ida, volta = SequenceMatcher(None, nova, outra).ratio(), SequenceMatcher(None, outra, nova).ratio()
        print(f"Semelhança da página de venda com {nome}: {ida:.0%} e {volta:.0%} (máx. {LIMITE_SEMELHANCA:.0%})")
        if max(ida, volta) > LIMITE_SEMELHANCA:
            erros.append(f"{VENDA} × {nome}: {max(ida, volta):.0%} de semelhança (máx. {LIMITE_SEMELHANCA:.0%})")


def verificar(caminho, erros, sitemap, llms):
    rel = os.path.relpath(caminho, RAIZ)
    p = Leitor()
    bruto_html = open(caminho, encoding="utf-8").read()
    p.feed(bruto_html)

    # Medição só depois do aceite (LGPD; Guia de Cookies da ANPD): nenhuma página pode trazer o
    # Google Analytics nem o Metricool no HTML — eles entram só pelo site.js, que pede o aceite.
    for rastreador in RASTREADORES:
        if rastreador in bruto_html:
            erros.append(f"{rel}: carrega {rastreador} direto no HTML (a medição só pode entrar pelo site.js, depois do aceite)")
    if 'src="/site.js"' not in bruto_html:
        erros.append(f"{rel}: sem /site.js (é ele que mostra o aviso de cookies e o link de preferências)")

    # Padrão de texto sobre a coleta (dono, 26/12/2026).
    visivel = re.sub(r"<!--[\s\S]*?-->|<style[\s\S]*?</style>|<script[\s\S]*?</script>", " ", bruto_html)
    partes = [html.unescape(re.sub(r"<[^>]+>", " ", visivel))]

    def _textos_json(no):   # JSON-LD: cada campo de texto é lido separado (o Google e as IAs leem)
        if isinstance(no, str):
            partes.append(no)
        elif isinstance(no, dict):
            for v in no.values():
                _textos_json(v)
        elif isinstance(no, list):
            for v in no:
                _textos_json(v)
    for bloco in p.jsonld:
        try:
            _textos_json(json.loads(bloco))
        except json.JSONDecodeError:
            pass   # o JSON inválido é acusado mais abaixo
    for frase in (f for parte in partes for f in frases_que_insinuam_acesso(parte)):
        erros.append(f"{rel}: frase fora do padrão de texto sobre a coleta: \"{frase[:160]}\"")

    # O mesmo vale para o que aparece no Google e no cartão do link: title e descrições são atributos.
    metas = dict(re.findall(r'<meta (?:name|property)="([^"]+)" content="([^"]*)"', bruto_html))
    for campo, valor in [("title", p.title)] + [(c, metas.get(c, "")) for c in ("description", "og:description", "twitter:description")]:
        for frase in frases_que_insinuam_acesso(html.unescape(valor)):
            erros.append(f"{rel}: {campo} fora do padrão de texto sobre a coleta: \"{frase[:160]}\"")

    # Quem opera o site: razão social e CNPJ no rodapé de toda página.
    rodape = bruto_html[bruto_html.rfind('<div class="copy">'):]
    for trecho in IDENTIFICACAO:
        if trecho not in rodape:
            erros.append(f"{rel}: rodapé sem \"{trecho}\" (razão social e CNPJ de quem opera o site)")

    # O contato precisa chegar dizendo de qual formulário veio.
    if p.tem_form and (not p.form_origem or p.campos_origem != [p.form_origem]):
        erros.append(f"{rel}: #form-lead com data-origem={p.form_origem!r} e campo oculto Origem={p.campos_origem} (precisam ser iguais)")

    objs = []
    for bruto in p.jsonld:
        try:
            objs.append(json.loads(bruto))
        except json.JSONDecodeError as e:
            erros.append(f"{rel}: JSON-LD inválido ({e})")
    t = tipos(objs)

    # O serviço descrito como software, na home e no /sobre/, com o preço publicado
    if rel in ("index.html", os.path.join("sobre", "index.html")):
        soft = t.get("SoftwareApplication", {})
        oferta = soft.get("offers", {})
        medida = oferta.get("priceSpecification", {})
        if (soft.get("applicationCategory"), soft.get("operatingSystem")) != ("BusinessApplication", "Web"):
            erros.append(f"{rel}: sem JSON-LD SoftwareApplication (BusinessApplication, Web)")
        elif (oferta.get("price"), oferta.get("priceCurrency"), medida.get("price"), medida.get("unitText")) != (
                "150.00", "BRL", "150.00", "por empresa (CNPJ) por mês") or "aggregateRating" in soft or "review" in soft:
            erros.append(f"{rel}: SoftwareApplication com oferta fora do esperado ou com nota de avaliação")

    # FAQ visível == JSON-LD FAQPage
    visivel = [(norm(q), norm(a)) for q, a in p.faq]
    ld = [(norm(x["name"]), norm(x["acceptedAnswer"]["text"])) for x in t.get("FAQPage", {}).get("mainEntity", [])]
    if visivel or ld:
        if visivel != ld:
            erros.append(f"{rel}: FAQ visível difere do JSON-LD FAQPage")
            for i, (v, j) in enumerate(zip(visivel, ld)):
                if v != j:
                    erros.append(f"   pergunta {i + 1}:\n     visível: {v}\n     JSON-LD: {j}")
            if len(visivel) != len(ld):
                erros.append(f"   quantidade: visível={len(visivel)} JSON-LD={len(ld)}")
        else:
            print(f"OK  {rel}: FAQ visível = JSON-LD ({len(ld)} perguntas)")

    # links internos: todo href "/..." precisa apontar para um arquivo existente
    for h in sorted(set(p.links)):
        if h.startswith("/") and not h.startswith("//"):
            alvo = h.split("#")[0].split("?")[0]
            if not alvo:
                continue
            arq = os.path.join(RAIZ, alvo.lstrip("/"), "index.html") if alvo.endswith("/") else os.path.join(RAIZ, alvo.lstrip("/"))
            if not os.path.exists(arq):
                erros.append(f"{rel}: link interno quebrado {h}")

    caminho_url = rel.replace(os.sep, "/")
    if caminho_url == f"{VENDA}/index.html":
        verificar_venda(rel, bruto_html, p, t, len(ld), "\n".join(partes), sitemap, llms, erros)
        return
    m = re.match(r"(guias|operadoras|sistemas|blog)/([^/]+)/index\.html$", caminho_url)
    if not m:
        return
    secao, slug = m.groups()
    url = f"{SITE}/{secao}/{slug}/"
    if secao in ("guias", "blog"):
        origem = {"guias": "guia_", "blog": "blog_"}[secao] + slug.replace("-", "_")
        tipos_ld = ("Article", "BreadcrumbList", "FAQPage")
    else:
        origem = ("sistema_" if secao == "sistemas" else "operadora_") + slug.replace("-", "_")
        tipos_ld = ("Service", "BreadcrumbList", "FAQPage")
    falhas = []
    if len(norm(p.title)) > 60:
        falhas.append(f"title com {len(norm(p.title))} caracteres (> 60)")
    if len(norm(p.desc)) > 155:
        falhas.append(f"description com {len(norm(p.desc))} caracteres (> 155)")
    for tipo in tipos_ld:
        if tipo not in t:
            falhas.append(f"sem JSON-LD {tipo}")
    if len(ld) != 4:
        falhas.append(f"FAQ com {len(ld)} perguntas (esperado 4)")
    if not p.tem_resposta:
        falhas.append("sem parágrafo-resposta (.resposta)")
    if secao != "blog" and not (p.tem_tabela or p.tem_ol):
        falhas.append("sem tabela nem lista numerada")
    palavras = len(norm(" ".join(p.texto_conteudo)).split())
    if secao == "guias" and not 900 <= palavras <= 1400:
        falhas.append(f"{palavras} palavras (esperado 900–1.400)")
    if secao == "blog" and not 500 <= palavras <= 1100:
        falhas.append(f"{palavras} palavras (esperado 500–1.100)")
    if "/preco/" not in p.links:
        falhas.append("sem link para /preco/")
    if "/conciliacao-3-way-postos/" not in p.links:
        falhas.append("sem link para /conciliacao-3-way-postos/")
    outros = {h for h in p.links if re.fullmatch(r"/guias/[^/]+/", h) and h != f"/guias/{slug}/"}
    if len(outros) < 2:
        falhas.append(f"só {len(outros)} link(s) para guias")
    if p.form_origem != origem:
        falhas.append(f"formulário com data-origem={p.form_origem!r} (esperado {origem!r})")
    cta = [o for tag, o in p.origens if o == origem]
    if len(cta) < 3:  # formulário + WhatsApp + e-mail
        falhas.append(f"CTA final com {len(cta)} elementos data-origem={origem!r} (esperado 3)")
    if url not in sitemap:
        falhas.append("fora do sitemap.xml")
    if url not in llms:
        falhas.append("fora do llms.txt")
    if EMOJI.search(open(caminho, encoding="utf-8").read()):
        falhas.append("contém emoji")
    if falhas:
        erros.extend(f"{rel}: {f}" for f in falhas)
    else:
        print(f"OK  {rel}: {palavras} palavras, title {len(norm(p.title))}, description {len(norm(p.desc))}")


LIMITE_SEMELHANCA = 0.60


def palavras_main(caminho):
    """Palavras do <main>, com o nome da operadora trocado por X."""
    p = Leitor()
    p.feed(open(caminho, encoding="utf-8").read())
    texto = norm(" ".join(p.texto_main))
    nome = norm(p.nome_atual)
    if nome:
        texto = re.sub(re.escape(nome), "X", texto, flags=re.I)
    return texto.split()


def semelhanca(secao, erros):
    """Matriz de semelhança (difflib, por palavras) entre as páginas de uma seção."""
    from difflib import SequenceMatcher
    paginas = sorted(glob.glob(os.path.join(RAIZ, secao, "*", "index.html")))
    nomes = [os.path.basename(os.path.dirname(c)) for c in paginas]
    textos = [palavras_main(c) for c in paginas]
    print("\nSemelhança entre páginas de %s (máx. %d%%):" % (secao, round(LIMITE_SEMELHANCA * 100)))
    print("           " + " ".join("%9s" % n[:9] for n in nomes))
    pior = 0
    for i, a in enumerate(nomes):
        linha = []
        for j, b in enumerate(nomes):
            if i == j:
                linha.append("        -")
                continue
            r = SequenceMatcher(None, textos[i], textos[j]).ratio()
            linha.append("%8d%%" % round(r * 100))
            if j > i:
                # a razão do difflib não é simétrica: vale o maior dos dois sentidos
                r = max(r, SequenceMatcher(None, textos[j], textos[i]).ratio())
                pior = max(pior, r)
                if r > LIMITE_SEMELHANCA:
                    erros.append(f"{secao}/{a} × {secao}/{b}: {r:.0%} de semelhança (máx. {LIMITE_SEMELHANCA:.0%})")
        print("%-10s " % a[:10] + " ".join(linha))
    if len(nomes) > 1:
        print("maior semelhança: %d%%" % round(pior * 100))


def avisar_datas_do_sitemap():
    """Só avisa: o merge por squash cria um commit com data nova, então atraso não pode ser erro."""
    from datetime import date
    import atualizar_sitemap
    try:
        entradas = atualizar_sitemap.entradas()
    except atualizar_sitemap.SemHistorico as e:
        print(f"AVISO  datas do sitemap.xml não conferidas: {e}")
        return
    atrasadas = [(u, a, d) for u, a, d in entradas
                 if d and (date.fromisoformat(d) - date.fromisoformat(a)).days > 7]
    for url, atual, data in atrasadas:
        print(f"AVISO  sitemap.xml: {url} com lastmod {atual}, mas a página mudou em {data}")
    if atrasadas:
        print("       rode python3 scripts/atualizar_sitemap.py depois do último commit de página")
    else:
        print(f"OK  sitemap.xml: datas em dia ({len(entradas)} endereços)")


def main():
    sitemap = open(os.path.join(RAIZ, "sitemap.xml"), encoding="utf-8").read()
    llms = open(os.path.join(RAIZ, "llms.txt"), encoding="utf-8").read()
    erros = []
    paginas = sorted(glob.glob(os.path.join(RAIZ, "**", "index.html"), recursive=True))
    for caminho in paginas:
        verificar(caminho, erros, sitemap, llms)
    semelhanca("operadoras", erros)
    semelhanca("sistemas", erros)
    semelhanca_venda(erros)
    for frase in frases_que_insinuam_acesso(llms):
        erros.append(f"llms.txt: frase fora do padrão de texto sobre a coleta: \"{frase[:160]}\"")
    # llms-full.txt precisa refletir o texto atual das páginas
    sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
    import gerar_llms_full
    atual = open(os.path.join(RAIZ, "llms-full.txt"), encoding="utf-8").read()
    if atual != gerar_llms_full.gerar():
        erros.append("llms-full.txt desatualizado: rode python3 scripts/gerar_llms_full.py")
    else:
        print("OK  llms-full.txt atualizado com o texto das páginas")
    avisar_datas_do_sitemap()
    for indice in ("guias", "operadoras", "sistemas"):
        if f"{SITE}/{indice}/" not in sitemap:
            erros.append(f"sitemap.xml: sem /{indice}/")
    if erros:
        print("\nFALHAS:")
        print("\n".join(erros))
        sys.exit(1)
    print(f"\nTudo certo: {len(paginas)} páginas verificadas.")


if __name__ == "__main__":
    main()
