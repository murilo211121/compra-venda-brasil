"""Conserta polígonos mal formados da malha municipal de 2010 (tbrugz/geodata-br).

Na fonte, dezenas de municípios (principalmente litorâneos: Rio de Janeiro, Vitória, Vila Velha,
Ilhabela...) vêm como UM Polygon cujo "anel externo" é uma ilhota e cujo território real está
registrado como "buraco". O mapa então desenha só a ilhota e o resto some.

Aqui cada anel é reclassificado pela geometria real: um anel é buraco somente se estiver DENTRO de
outro anel (profundidade ímpar de aninhamento); caso contrário é uma parte separada (ilha ou
continente). O resultado é Polygon ou MultiPolygon válido, com o anel maior como contorno principal.

Uso: python3 consertar-aneis.py <entrada.geojson> <saida.geojson>
"""
import json
import sys


def area(anel):
    a = 0.0
    for i in range(len(anel)):
        x1, y1 = anel[i - 1][0], anel[i - 1][1]
        x2, y2 = anel[i][0], anel[i][1]
        a += (x1 + x2) * (y2 - y1)
    return abs(a) / 2


def caixa(anel):
    xs = [p[0] for p in anel]
    ys = [p[1] for p in anel]
    return min(xs), min(ys), max(xs), max(ys)


def ponto_dentro(x, y, anel):
    dentro = False
    j = len(anel) - 1
    for i in range(len(anel)):
        xi, yi = anel[i][0], anel[i][1]
        xj, yj = anel[j][0], anel[j][1]
        if (yi > y) != (yj > y) and x < (xj - xi) * (y - yi) / ((yj - yi) or 1e-300) + xi:
            dentro = not dentro
        j = i
    return dentro


def anel_dentro(a, b, caixa_b):
    """a está dentro de b? Testa vários vértices (anéis vizinhos podem tocar em pontos isolados)."""
    ax0, ay0, ax1, ay1 = caixa(a)
    if ax0 < caixa_b[0] or ay0 < caixa_b[1] or ax1 > caixa_b[2] or ay1 > caixa_b[3]:
        return False
    passo = max(1, len(a) // 7)
    amostra = a[::passo][:7]
    votos = sum(1 for p in amostra if ponto_dentro(p[0], p[1], b))
    return votos * 2 > len(amostra)


def reorganizar(aneis):
    aneis = [r for r in aneis if len(r) >= 4 and area(r) > 0]
    aneis.sort(key=area, reverse=True)
    caixas = [caixa(r) for r in aneis]
    pais = []  # para cada anel, o índice do menor anel maior que o contém
    for i, r in enumerate(aneis):
        pai = None
        for j in range(i - 1, -1, -1):  # do menor para o maior entre os que são maiores
            if anel_dentro(r, aneis[j], caixas[j]):
                pai = j
                break
        pais.append(pai)
    profundidade = []
    for i in range(len(aneis)):
        d, p = 0, pais[i]
        while p is not None:
            d, p = d + 1, pais[p]
        profundidade.append(d)
    poligonos = {}
    for i, r in enumerate(aneis):
        if profundidade[i] % 2 == 0:  # contorno externo (continente ou ilha, inclusive ilha dentro de lago)
            poligonos[i] = [r]
    for i, r in enumerate(aneis):
        if profundidade[i] % 2 == 1:  # buraco do contorno que o contém
            poligonos[pais[i]].append(r)
    return [poligonos[k] for k in sorted(poligonos)]


def consertar(geom):
    partes = [geom["coordinates"]] if geom["type"] == "Polygon" else geom["coordinates"]
    aneis = [anel for poligono in partes for anel in poligono]
    novos = reorganizar(aneis)
    if len(novos) == 1:
        return {"type": "Polygon", "coordinates": novos[0]}
    return {"type": "MultiPolygon", "coordinates": novos}


def resumo(geom):
    partes = [geom["coordinates"]] if geom["type"] == "Polygon" else geom["coordinates"]
    return round(sum(area(p[0]) - sum(area(h) for h in p[1:]) for p in partes), 6)


if __name__ == "__main__":
    entrada, saida = sys.argv[1], sys.argv[2]
    dados = json.load(open(entrada, encoding="utf-8"))
    mudados = []
    for f in dados["features"]:
        antes = resumo(f["geometry"])
        f["geometry"] = consertar(f["geometry"])
        depois = resumo(f["geometry"])
        if abs(depois - antes) > 1e-6:
            mudados.append(f"{f['properties'].get('id')} {f['properties'].get('name')}")
    json.dump(dados, open(saida, "w", encoding="utf-8"))
    print(f"consertar-aneis: {len(mudados)} municípios corrigidos")
    for m in mudados:
        print("  ", m)
