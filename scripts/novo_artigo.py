#!/usr/bin/env python3
"""Cria um artigo em /blog/<slug>/ a partir de um rascunho em JSON (só biblioteca padrão).

    python3 scripts/novo_artigo.py rascunho.json [--data AAAA-MM-DD]

O molde é a página de um guia (cabeçalho, menu, formulário e rodapé). O script cria a página,
refaz o índice /blog/, põe o endereço no sitemap.xml e no llms.txt, garante o link "Blog" no
rodapé de todas as páginas e atualiza o llms-full.txt. Rodar de novo com o mesmo slug refaz a página.

O texto do rascunho entra sempre escapado: só valem **negrito** e [texto](/endereço-interno/).
Depois rode scripts/verificar_paginas.py, que confere o resultado.
"""
import argparse, datetime, glob, html, json, os, re, sys

RAIZ = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SITE = "https://backupconciliacao.com.br"
MOLDE = "quanto-custa-conciliadora-para-postos"
MESES = ("janeiro fevereiro março abril maio junho julho agosto setembro outubro novembro dezembro").split()
ICONE = ('<div class="ico"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 3h10l4 4v14H5z"/>'
         '<path d="M8 9h8M8 13h8M8 17h5"/></svg></div>')
TITULO_INDICE = "Blog: cartões na rotina do posto | Backup Conciliação"
DESC_INDICE = "Casos do dia a dia de cartão, frota, vale e Pix em redes de postos: o sintoma, o que conferir e como resolver."


def ler(p):
    with open(os.path.join(RAIZ, p), encoding="utf-8", newline="") as f:
        return f.read().replace("\r\n", "\n")


def gravar(p, s):
    p = os.path.join(RAIZ, p)
    os.makedirs(os.path.dirname(p), exist_ok=True)
    with open(p, "w", encoding="utf-8", newline="") as f:
        f.write(s)


def esc(s):
    return html.escape(" ".join(str(s).split()), quote=False)


def rico(s):
    """Texto escapado com **negrito** e link interno."""
    s = re.sub(r"\*\*(.+?)\*\*", r"<strong>\1</strong>", esc(s))
    return re.sub(r"\[([^\]]+)\]\((/[a-z0-9/-]*)\)", r'<a href="\2">\1</a>', s)


def ld(o):
    # "<" escapado: nenhum texto do rascunho fecha a tag <script>
    return '<script type="application/ld+json">\n' + json.dumps(o, ensure_ascii=False, indent=2).replace("<", "\\u003c") + "\n</script>"


def trilha(itens):
    return ld({"@context": "https://schema.org", "@type": "BreadcrumbList", "itemListElement": [
        {"@type": "ListItem", "position": i + 1, "name": n, "item": SITE + u} for i, (n, u) in enumerate(itens)]})


def cabeca(molde, title, desc, h1, url, tipo, blocos):
    h = molde[:molde.index('<script type="application/ld+json">')]
    h = re.sub(r"<title>.*?</title>", lambda _: f"<title>{esc(title)}</title>", h)
    d, t = html.escape(desc), html.escape(h1)
    for k, v in {"description": d, "og:title": t, "twitter:title": t, "og:description": d, "twitter:description": d,
                 "og:url": SITE + url, "og:type": tipo}.items():
        h, n = re.subn(r'(<meta (?:name|property)="%s" content=")[^"]*' % re.escape(k), lambda m: m[1] + v, h)
        if n != 1:
            raise SystemExit(f"molde sem a meta {k}")
    h, n = re.subn(r'(<link rel="canonical" href=")[^"]*', lambda m: m[1] + SITE + url, h)
    if n != 1:
        raise SystemExit("molde sem canonical")
    return h + "\n".join(blocos) + "\n\n</head>\n"


def topo(itens, eyebrow, h1, lead, origem, data=""):
    li = "".join(f'          <li><a href="{u}">{esc(n)}</a></li>\n' for n, u in itens[:-1])
    return f'''<main>
  <div class="page-hero">
    <div class="wrap">
      <nav class="crumbs" aria-label="Você está em">
        <ol>
{li}          <li aria-current="page">{esc(itens[-1][0])}</li>
        </ol>
      </nav>
      <span class="eyebrow">{esc(eyebrow)}</span>
      <h1>{esc(h1)}</h1>
      <p class="lead">{esc(lead)}</p>
{data}      <div class="hero-cta">
        <a href="#contato" data-origem="topo_{origem}" class="btn btn-primary">Use e pague após 30 dias</a>
        <a href="/preco/" class="btn btn-ghost">Calcular o preço da rede</a>
      </div>
    </div>
  </div>
'''


def corpo_e_menu(molde):
    return molde[molde.index("<body>"):molde.index("<main>")].replace(' aria-current="page"', "")


def contato_e_rodape(molde, origem, url):
    f = molde[molde.index('\n  <section id="contato">'):]
    velho_o, velho_u = "guia_" + MOLDE.replace("-", "_"), f"/guias/{MOLDE}/"
    if velho_o not in f or velho_u not in f:
        raise SystemExit("o formulário do molde mudou: confira origem e endereço")
    return f.replace(velho_o, origem).replace(SITE + velho_u, SITE + url)


def bloco(b):
    (tipo, v), = b.items()
    if tipo == "p":
        return f"      <p>{rico(v)}</p>\n"
    if tipo in ("ul", "ol"):
        return f"      <{tipo}>\n" + "".join(f"        <li>{rico(x)}</li>\n" for x in v) + f"      </{tipo}>\n"
    if tipo == "tabela":
        cab = "".join(f"<th>{rico(x)}</th>" for x in v["cabecalho"])
        lin = "".join("            <tr>" + "".join(f"<td>{rico(x)}</td>" for x in l) + "</tr>\n" for l in v["linhas"])
        return ('      <div class="tabela-wrap">\n        <table class="tabela">\n'
                f"          <thead><tr>{cab}</tr></thead>\n          <tbody>\n{lin}          </tbody>\n"
                "        </table>\n      </div>\n")
    raise SystemExit(f"bloco desconhecido: {tipo}")


def nome_do_guia(slug):
    m = re.search(r"<h1>(.*?)</h1>", ler(f"guias/{slug}/index.html"))
    return m[1]


def artigo(r, data):
    slug = r["slug"]
    if not re.fullmatch(r"[a-z0-9]+(-[a-z0-9]+){1,9}", slug):
        raise SystemExit("slug inválido")
    if len(r["faq"]) != 4 or len(set(r["guias"])) != 2:
        raise SystemExit("o artigo precisa de 4 perguntas e 2 guias")
    molde, url = ler(f"guias/{MOLDE}/index.html"), f"/blog/{slug}/"
    origem = "blog_" + slug.replace("-", "_")
    itens = [("Início", "/"), ("Blog", "/blog/"), (r["titulo"], url)]
    org = {"@type": "Organization", "@id": SITE + "/#empresa", "name": "Backup Conciliação", "url": SITE + "/"}
    art = ld({"@context": "https://schema.org", "@type": "Article", "headline": r["titulo"], "description": r["descricao"],
              "inLanguage": "pt-BR", "datePublished": data, "dateModified": data, "mainEntityOfPage": SITE + url,
              "url": SITE + url, "image": SITE + "/og-image.png",
              "author": {"@type": "Person", "name": "Renato Souza", "url": SITE + "/sobre/"},
              "publisher": {**org, "logo": {"@type": "ImageObject", "url": SITE + "/logo.png"}}})
    perguntas = ld({"@context": "https://schema.org", "@type": "FAQPage", "mainEntity": [
        {"@type": "Question", "name": " ".join(q.split()), "acceptedAnswer": {"@type": "Answer", "text": " ".join(a.split())}}
        for q, a in r["faq"]]})
    d = datetime.date.fromisoformat(data)
    linha = (f'      <p class="guia-data">Por Renato Souza, {d.day}{"º" if d.day == 1 else ""} de {MESES[d.month - 1]} '
             f"de {d.year}</p>\n")
    p = cabeca(molde, r["title"], r["descricao"], r["titulo"], url, "article", [art, trilha(itens), perguntas])
    p += corpo_e_menu(molde) + topo(itens, "Blog", r["titulo"], r["chamada"], origem, linha)
    p += f'\n  <section>\n    <div class="wrap artigo">\n      <p class="resposta">{rico(r["resposta"])}</p>\n\n'
    for s in r["secoes"]:
        p += f"      <h2>{esc(s['h2'])}</h2>\n" + "".join(bloco(b) for b in s["blocos"]) + "\n"
    g = [f'<a href="/guias/{x}/">{nome_do_guia(x)}</a>' for x in r["guias"]]
    p += ('      <div class="relacionado">\n'
          f"        <b>Continue lendo:</b> {g[0]} e {g[1]}. Entenda a "
          '<a href="/conciliacao-3-way-postos/">conciliação 3-way</a> ou veja o <a href="/preco/">preço por empresa</a>.\n'
          "      </div>\n    </div>\n  </section>\n")
    p += ('\n  <section id="faq" class="alt">\n    <div class="wrap">\n      <div class="sec-head">\n'
          '        <span class="kicker">Perguntas frequentes</span>\n        <h2>Dúvidas comuns</h2>\n      </div>\n'
          '      <div class="faq">\n')
    for q, a in r["faq"]:
        p += f"        <details>\n          <summary>{esc(q)}</summary>\n          <p>{esc(a)}</p>\n        </details>\n"
    p += "      </div>\n    </div>\n  </section>\n" + contato_e_rodape(molde, origem, url)
    gravar(f"blog/{slug}/index.html", p)
    return url


def publicados():
    """[(data, slug, título, chamada, resposta)] do mais novo para o mais antigo, lido das próprias páginas."""
    saida = []
    for arq in glob.glob(os.path.join(RAIZ, "blog", "*", "index.html")):
        slug = os.path.basename(os.path.dirname(arq))
        s = ler(f"blog/{slug}/index.html")
        saida.append((re.search(r'"datePublished": "([^"]+)"', s)[1], slug, re.search(r"<h1>(.*?)</h1>", s)[1],
                      re.search(r'<p class="lead">(.*?)</p>', s)[1], re.search(r'<p class="resposta">(.*?)</p>', s)[1]))
    return sorted(saida, reverse=True)


def indice(posts):
    molde, url = ler(f"guias/{MOLDE}/index.html"), "/blog/"
    itens = [("Início", "/"), ("Blog", url)]
    lista = ld({"@context": "https://schema.org", "@type": "Blog", "name": "Blog da Backup Conciliação", "url": SITE + url,
                "description": DESC_INDICE, "inLanguage": "pt-BR", "blogPost": [
                    {"@type": "BlogPosting", "headline": html.unescape(t), "url": f"{SITE}/blog/{s}/", "datePublished": d}
                    for d, s, t, _, _ in posts]})
    cartoes = "".join(f'''      <a class="gcard guia-card" href="/blog/{s}/">
        {ICONE}
        <h3>{t}</h3>
        <p>{c}</p>
        <span class="guia-ler">Ler o artigo &rarr;</span>
      </a>
''' for _, s, t, c, _ in posts)
    p = cabeca(molde, TITULO_INDICE, DESC_INDICE, "Blog: cartões na rotina do posto", url, "website", [lista, trilha(itens)])
    p += corpo_e_menu(molde) + topo(itens, "Blog", "Cartões na rotina do posto",
                                    "Situações reais de quem vive a rotina de cartões em postos há mais de 10 anos, sem identificar ninguém.",
                                    "blog_indice")
    p += f'\n  <section>\n    <div class="wrap">\n      <div class="grid3 guias-grid">\n{cartoes}      </div>\n    </div>\n  </section>\n'
    gravar("blog/index.html", p + contato_e_rodape(molde, "blog_indice", url))


def sitemap_e_llms(posts, data):
    s = ler("sitemap.xml")
    for u in ["/blog/"] + [f"/blog/{x[1]}/" for x in posts]:
        if f"<loc>{SITE}{u}</loc>" not in s:
            s = s.replace("</urlset>", f"  <url>\n    <loc>{SITE}{u}</loc>\n    <lastmod>{data}</lastmod>\n"
                          "    <changefreq>monthly</changefreq>\n    <priority>0.7</priority>\n  </url>\n</urlset>")
    gravar("sitemap.xml", s)
    l = re.sub(r"\n## Blog\n.*?(?=\n## |\Z)", "", ler("llms.txt"), flags=re.S).rstrip("\n")
    limpo = lambda t: html.unescape(re.sub(r"<[^>]+>", "", t))
    l += f"\n\n## Blog\n\n- [Índice do blog]({SITE}/blog/): casos do dia a dia de cartões em postos.\n"
    l += "".join(f"- [{limpo(t)}]({SITE}/blog/{s}/): {limpo(r)}\n" for _, s, t, _, r in posts)
    gravar("llms.txt", l)


def rodape():
    """Link "Blog" no rodapé de toda página, depois do Radar do mercado (ou de Guias, onde não há Radar)."""
    alvo = re.compile(r'^([ \t]*)<li><a href="/(?:radar|guias)/">(?:Radar do mercado|Guias)</a></li>\n'
                      r'(?![ \t]*<li><a href="/radar/">)', re.M)
    for arq in glob.glob(os.path.join(RAIZ, "**", "index.html"), recursive=True):
        rel = os.path.relpath(arq, RAIZ)
        s = ler(rel)
        if '<li><a href="/blog/">Blog</a></li>' in s:
            continue
        novo, n = alvo.subn(lambda m: m[0] + m[1] + '<li><a href="/blog/">Blog</a></li>\n', s, count=1)
        if n:
            gravar(rel, novo)
        else:
            print(f"AVISO  {rel}: rodapé sem Radar nem Guias; o link do blog não entrou")


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("rascunho")
    ap.add_argument("--data", default=datetime.date.today().isoformat())
    a = ap.parse_args()
    with open(a.rascunho, encoding="utf-8") as f:
        url = artigo(json.load(f), a.data)
    posts = publicados()
    indice(posts)
    sitemap_e_llms(posts, a.data)
    rodape()
    sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
    import gerar_llms_full
    with open(gerar_llms_full.SAIDA, "w", encoding="utf-8", newline="\n") as f:
        f.write(gerar_llms_full.gerar())
    print(SITE + url)


if __name__ == "__main__":
    main()
