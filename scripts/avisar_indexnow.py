#!/usr/bin/env python3
"""Avisa o IndexNow (Bing, Copilot e outros) das páginas alteradas (só biblioteca padrão).

Quem roda é o .github/workflows/indexnow.yml, a cada push no main:

    python3 scripts/avisar_indexnow.py <commit-antes> <commit-depois>
    python3 scripts/avisar_indexnow.py --simular <commit-antes> <commit-depois>   # só mostra a lista

O push dispara o aviso antes de o GitHub Pages terminar de publicar. Por isso ele espera, por
até cinco minutos, cada endereço responder 200 já com o conteúdo novo. No fim do prazo, quem
responde 200 entra na lista mesmo que o conteúdo não seja idêntico ao do repositório (alguém no
caminho pode reescrever o HTML); quem não responde 200 fica de fora.

Nada aqui derruba o fluxo: recusa do IndexNow fica no log, e o site já está publicado.
"""
import glob, json, os, re, subprocess, sys, time
import urllib.error, urllib.request

RAIZ = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
HOST = "backupconciliacao.com.br"
SITE = f"https://{HOST}/"
API = "https://api.indexnow.org/indexnow"
PRAZO_S, INTERVALO_S = 300, 15


def git(*args):
    r = subprocess.run(["git", "-C", RAIZ, *args], capture_output=True, text=True, encoding="utf-8")
    return r.stdout if r.returncode == 0 else None


def chave():
    """O nome do arquivo de 32 caracteres hexadecimais que já está na raiz do site."""
    for caminho in glob.glob(os.path.join(RAIZ, "*.txt")):
        nome = os.path.basename(caminho)[:-4]
        if re.fullmatch(r"[0-9a-f]{32}", nome):
            return nome
    return None


def nao_publicados():
    """Itens do `exclude` do _config.yml: o GitHub Pages não os publica."""
    texto = open(os.path.join(RAIZ, "_config.yml"), encoding="utf-8").read()
    bloco = re.search(r"^exclude:[ \t]*\n((?:[ \t]*-[^\n]*\n?)+)", texto, re.M)
    return [i.strip().strip("\"'") for i in re.findall(r"-[ \t]*([^\n#]+)", bloco[1])] if bloco else []


def publicado(arquivo, fora):
    if any(parte.startswith((".", "_")) for parte in arquivo.split("/")):
        return False
    return not any(arquivo == item or arquivo.startswith(item.rstrip("/") + "/") for item in fora)


def paginas_alteradas(antes, depois):
    """{endereço: arquivo} das páginas e dos llms*.txt mudados entre os dois commits."""
    if not antes or git("cat-file", "-e", f"{antes}^{{commit}}") is None:
        antes = f"{depois}^"   # primeiro push da branch ou histórico reescrito
    saida = git("diff", "--name-only", "-z", "--diff-filter=d", antes, depois) or ""
    fora, lista = nao_publicados(), {}
    for arquivo in sorted(filter(None, saida.split("\0"))):
        pagina = os.path.basename(arquivo) == "index.html"
        if (pagina or re.fullmatch(r"llms[^/]*\.txt", arquivo)) and publicado(arquivo, fora):
            lista[SITE + (arquivo[:-len("index.html")] if pagina else arquivo)] = arquivo
    return lista


def pedir(url, corpo=None):
    """(status, corpo) de um GET, ou de um POST JSON quando há corpo. Falha de rede: status 0."""
    dados = None if corpo is None else json.dumps(corpo).encode("utf-8")
    req = urllib.request.Request(url, data=dados, headers={
        "User-Agent": "backupconciliacao-indexnow/1.0", "Cache-Control": "no-cache",
        **({"Content-Type": "application/json; charset=utf-8"} if dados else {})})
    try:
        with urllib.request.urlopen(req, timeout=20) as r:
            return r.status, r.read()
    except urllib.error.HTTPError as e:
        return e.code, e.read()
    except OSError as e:   # inclui URLError e tempo esgotado
        return 0, str(e).encode("utf-8")


def esperar_publicacao(lista):
    """Endereços que respondem 200, esperando a versão nova até o fim do prazo."""
    fim, faltam, no_ar = time.monotonic() + PRAZO_S, dict(lista), set()
    while True:
        for url, arquivo in list(faltam.items()):
            status, corpo = pedir(url)
            no_ar.discard(url)
            if status == 200:
                no_ar.add(url)
                if corpo == open(os.path.join(RAIZ, arquivo), "rb").read():
                    del faltam[url]
        if not faltam or time.monotonic() + INTERVALO_S > fim:
            break
        time.sleep(INTERVALO_S)
    for url in faltam:
        print(f"{'200, conteúdo diferente do repositório' if url in no_ar else 'fora da lista (não respondeu 200)'}: {url}")
    return [url for url in lista if url in no_ar]


def main(args):
    simular = "--simular" in args
    args = [a for a in args if a != "--simular"]
    if len(args) != 2:
        print("Uso: avisar_indexnow.py [--simular] <commit-antes> <commit-depois>")
        return 1
    lista, k = paginas_alteradas(*args), chave()
    print(f"{len(lista)} endereço(s) alterado(s):", *lista, sep="\n  ")
    if simular or not lista:
        return 0
    if not k:
        print("Sem a chave IndexNow na raiz: nada foi enviado.")
        return 0
    urls = esperar_publicacao(lista)
    if not urls:
        print("Nenhum endereço no ar dentro do prazo: nada foi enviado.")
        return 0
    status, corpo = pedir(API, {"host": HOST, "key": k, "keyLocation": f"{SITE}{k}.txt", "urlList": urls})
    situacao = "aceito" if status in (200, 202) else "NÃO aceito"
    print(f"IndexNow: {situacao} (status {status}), {len(urls)} endereço(s). {corpo[:500].decode('utf-8', 'replace')}")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
