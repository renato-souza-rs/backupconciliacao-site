#!/usr/bin/env python3
"""Põe no sitemap.xml a data verdadeira de cada página (só biblioteca padrão).

O lastmod de cada endereço passa a ser a data do último commit que mudou o arquivo
FORA do <header> e do <footer>. Os dois são iguais em todas as páginas: um link novo neles daria a data
de hoje ao site inteiro, e data que não corresponde a mudança real faz o buscador
ignorar o campo.

Rode depois do último commit que mexer em página e faça o commit do sitemap.xml:

    python3 scripts/atualizar_sitemap.py

Precisa do histórico completo. Em clone raso ele para sem escrever nada; antes, rode
`git fetch --unshallow`. O scripts/verificar_paginas.py avisa quando a data ficou para trás.
"""
import os, re, subprocess, sys

RAIZ = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SITE = "https://backupconciliacao.com.br/"
SITEMAP = os.path.join(RAIZ, "sitemap.xml")
ENTRADA = re.compile(r"(<loc>([^<]+)</loc>\s*<lastmod>)([^<]*)(</lastmod>)")


class SemHistorico(Exception):
    pass


def git(*args):
    r = subprocess.run(["git", "-C", RAIZ, *args], capture_output=True, text=True, encoding="utf-8")
    return r.stdout if r.returncode == 0 else None


def exigir_historico():
    raso = git("rev-parse", "--is-shallow-repository")
    if raso is None:
        raise SemHistorico("esta pasta não é um repositório git")
    if raso.strip() == "true":
        raise SemHistorico("clone raso: rode `git fetch --unshallow` antes")


def arquivo_da_url(url):
    """https://.../preco/ -> preco/index.html; https://.../llms.txt -> llms.txt"""
    rel = url[len(SITE):] if url.startswith(SITE) else ""
    return rel + "index.html" if rel == "" or rel.endswith("/") else rel


def sem_menu_e_rodape(texto):
    return None if texto is None else re.sub(r"<(header|footer)\b[\s\S]*?</\1>", "", texto)


def data_da_mudanca(arquivo):
    """Data (AAAA-MM-DD) do último commit que mudou o arquivo fora do menu e do rodapé, ou None."""
    for linha in (git("log", "--format=%H %cs", "--", arquivo) or "").splitlines():
        commit, data = linha.split()
        if sem_menu_e_rodape(git("show", f"{commit}:{arquivo}")) != sem_menu_e_rodape(git("show", f"{commit}^:{arquivo}")):
            return data
    return None


def entradas():
    """(url, lastmod atual, data da última mudança) de cada endereço do sitemap.xml."""
    exigir_historico()
    texto = open(SITEMAP, encoding="utf-8").read()
    return [(url, atual, data_da_mudanca(arquivo_da_url(url))) for _, url, atual, _ in ENTRADA.findall(texto)]


def main():
    try:
        datas = {url: data for url, _, data in entradas()}
    except SemHistorico as e:
        print(f"sitemap.xml não foi alterado: {e}.")
        return 1
    antes = open(SITEMAP, encoding="utf-8").read()
    depois = ENTRADA.sub(lambda m: m[1] + (datas[m[2]] or m[3]) + m[4], antes)
    for url, data in datas.items():
        if data is None:
            print(f"AVISO  {url}: arquivo sem commit; a data ficou como estava.")
    if git("status", "--porcelain", "--", "*index.html", "llms.txt"):
        print("AVISO  há página alterada sem commit: faça o commit e rode de novo.")
    if depois == antes:
        print("sitemap.xml já estava certo.")
        return 0
    open(SITEMAP, "w", encoding="utf-8").write(depois)
    n = sum(a != b for a, b in zip(antes.splitlines(), depois.splitlines()))
    print(f"sitemap.xml: {n} data(s) atualizada(s).")
    return 0


if __name__ == "__main__":
    sys.exit(main())
