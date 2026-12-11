"""Etapas em Python do gerar-dados.sh (municípios). Uso: python3 montar-municipios.py <etapa> <pasta_tmp>

Etapas:
  preparar  -> separa a malha 2010 (detalhada) em vizinhos/resto das cidades criadas depois,
               e extrai os polígonos dessas cidades das malhas mais novas
  juntar    -> junta tudo, coloca sigla da UF e nome atual em cada município
  indice    -> gera public/data/municipios.json (lista para a busca)
"""
import json
import sqlite3
import struct
import sys

etapa, tmp = sys.argv[1], sys.argv[2]
UFS = json.load(open("scripts/ufs.json", encoding="utf-8"))

# Municípios instalados depois da malha de 2010 (polígono vem da malha mais nova)
NOVOS = ["1504752", "2206720", "4212650", "4220000", "4314548", "5006275"]
# Municípios mais novos que o pacote acima: polígono da malha IBGE 2024 publicada pelo geobr (Ipea)
NOVOS_2024 = ["5101837"]  # Boa Esperança do Norte (MT), instalado em 2025
# Nomes atuais oficiais que a lista de origem ainda traz com o nome antigo
RENOMEADOS = {2401305: ("Campo Grande", "Augusto Severo"), 2405306: ("Boa Saúde", "Januário Cicco")}


def carregar_lista():
    return json.loads(open(f"{tmp}/municipios.json", encoding="utf-8-sig").read())


def bbox(geom):
    xs, ys = [], []

    def w(c):
        if isinstance(c[0], (int, float)):
            xs.append(c[0]); ys.append(c[1])
        else:
            for x in c:
                w(x)

    w(geom["coordinates"])
    return min(xs), min(ys), max(xs), max(ys)


def ler_wkb(b, i=0):
    """Lê geometria WKB (Polygon/MultiPolygon) e devolve (geojson, posição)."""
    ordem = "<" if b[i] == 1 else ">"
    tipo = struct.unpack_from(ordem + "I", b, i + 1)[0] % 1000
    i += 5

    def anel(i):
        n = struct.unpack_from(ordem + "I", b, i)[0]
        i += 4
        pts = [list(struct.unpack_from(ordem + "dd", b, i + k * 16)) for k in range(n)]
        return [[round(x, 6), round(y, 6)] for x, y in pts], i + n * 16

    def poligono(i):
        n = struct.unpack_from(ordem + "I", b, i)[0]
        i += 4
        aneis = []
        for _ in range(n):
            r, i = anel(i)
            aneis.append(r)
        return aneis, i

    if tipo == 3:
        p, i = poligono(i)
        return {"type": "Polygon", "coordinates": p}, i
    if tipo == 6:
        n = struct.unpack_from(ordem + "I", b, i)[0]
        i += 4
        partes = []
        for _ in range(n):
            g, i = ler_wkb(b, i)
            partes.append(g["coordinates"])
        return {"type": "MultiPolygon", "coordinates": partes}, i
    raise ValueError(f"tipo WKB não suportado: {tipo}")


def ler_gpkg(caminho, codigos):
    """Extrai municípios de um GeoPackage do geobr (cabeçalho GPKG + WKB, SIRGAS 2000 ~ WGS84)."""
    con = sqlite3.connect(caminho)
    tabela = con.execute("select table_name from gpkg_contents where data_type='features'").fetchone()[0]
    saida = []
    for codigo, blob in con.execute(f"select code_muni, geom from '{tabela}'"):
        if str(int(codigo)) not in codigos:
            continue
        flags = blob[3]
        tam_envelope = {0: 0, 1: 32, 2: 48, 3: 48, 4: 64}[(flags >> 1) & 7]
        geom, _ = ler_wkb(blob, 8 + tam_envelope)
        saida.append({"type": "Feature", "properties": {"codigo": int(codigo)}, "geometry": geom})
    return saida


def fc(features):
    return {"type": "FeatureCollection", "features": features}


if etapa == "preparar":
    novo = {x["municipioCodigo"]: x for x in json.load(open(f"{tmp}/pacote/package/municipios-poligonos.json", encoding="utf-8"))}
    novos = [{"type": "Feature", "properties": {"codigo": int(c)}, "geometry": novo[c]["poligono"]} for c in NOVOS]
    novos += ler_gpkg(f"{tmp}/mt2024.gpkg", set(NOVOS_2024))
    assert len(novos) == len(NOVOS) + len(NOVOS_2024), "faltou polígono de município novo"
    caixas = [bbox(f["geometry"]) for f in novos]
    vizinhos, resto = [], []
    for f in json.load(open(f"{tmp}/mun2010.json", encoding="utf-8"))["features"]:
        f["properties"] = {"codigo": int(f["properties"]["id"])}
        b = bbox(f["geometry"])
        toca = any(not (b[2] < n[0] or b[0] > n[2] or b[3] < n[1] or b[1] > n[3]) for n in caixas)
        (vizinhos if toca else resto).append(f)
    json.dump(fc(novos), open(f"{tmp}/novos.json", "w"))
    json.dump(fc(vizinhos), open(f"{tmp}/vizinhos.json", "w"))
    json.dump(fc(resto), open(f"{tmp}/resto.json", "w"))
    print(f"preparar: {len(novos)} novos, {len(vizinhos)} vizinhos, {len(resto)} demais")

elif etapa == "juntar":
    nomes = {}
    for m in carregar_lista():
        nomes[m["codigo_ibge"]] = RENOMEADOS.get(m["codigo_ibge"], (m["nome"],))[0]
    d = json.load(open(f"{tmp}/mesclado.json", encoding="utf-8"))
    for f in d["features"]:
        c = int(f["properties"]["codigo"])
        f["properties"] = {"codigo": c, "nome": nomes[c], "uf": UFS[str(c)[:2]][0]}
    json.dump(d, open(f"{tmp}/municipios_uf.json", "w", encoding="utf-8"), ensure_ascii=False)
    print(f"juntar: {len(d['features'])} municípios com polígono")

elif etapa == "indice":
    com_poligono = {f["properties"]["codigo"] for f in json.load(open(f"{tmp}/municipios_uf.json", encoding="utf-8"))["features"]}
    out = []
    for m in carregar_lista():
        c = m["codigo_ibge"]
        nome, antigo = RENOMEADOS.get(c, (m["nome"], ""))
        out.append([c, nome, UFS[str(m["codigo_uf"])][0], round(m["longitude"], 4), round(m["latitude"], 4),
                    m["capital"], 1 if c in com_poligono else 0, antigo])
    out.sort(key=lambda r: (r[1], r[2]))
    dados = {"campos": ["codigo", "nome", "uf", "lng", "lat", "capital", "temPoligono", "nomeAntigo"], "municipios": out}
    json.dump(dados, open("public/data/municipios.json", "w", encoding="utf-8"), ensure_ascii=False, separators=(",", ":"))
    print(f"indice: {len(out)} municípios; sem polígono: {[r[1] for r in out if not r[6]]}")
