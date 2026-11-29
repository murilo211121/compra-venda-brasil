"""Monta public/data/estados.geojson e src/data/estados.ts. Chamado por gerar-dados.sh."""
import collections
import json
import sys

tmp = sys.argv[1]
ufs = json.load(open("scripts/ufs.json", encoding="utf-8"))

est = json.load(open(f"{tmp}/estados_raw.json", encoding="utf-8"))
for f in est["features"]:
    c = f["properties"]["uf"]
    s, n, r = ufs[c]
    f["id"] = int(c)
    f["properties"] = {"codigo_ibge": int(c), "sigla": s, "nome": n, "regiao": r}
json.dump(est, open("public/data/estados.geojson", "w", encoding="utf-8"), ensure_ascii=False, separators=(",", ":"))

pontos = json.load(open(f"{tmp}/pontos.json", encoding="utf-8"))
pts = {}
for f in pontos["features"]:
    pts[ufs[f["properties"]["uf"]][0]] = f["geometry"]["coordinates"]

mun = json.loads(open(f"{tmp}/municipios.json", encoding="utf-8-sig").read())
cnt = collections.Counter(str(m["codigo_uf"]) for m in mun)


def bbox(geom):
    xs, ys = [], []

    def walk(c):
        if isinstance(c[0], (int, float)):
            xs.append(c[0]); ys.append(c[1])
        else:
            for x in c:
                walk(x)

    walk(geom["coordinates"])
    return [round(min(xs), 3), round(min(ys), 3), round(max(xs), 3), round(max(ys), 3)]


bboxes = {f["properties"]["sigla"]: bbox(f["geometry"]) for f in est["features"]}
lista = []
for c, (s, n, r) in sorted(ufs.items(), key=lambda kv: kv[1][1]):
    lista.append({"codigoIbge": int(c), "sigla": s, "nome": n, "regiao": r,
                  "municipios": cnt[c], "rotulo": pts[s], "bbox": bboxes[s]})

ts = ("// Gerado por scripts/gerar-dados.sh — não editar à mão.\n"
      "import type { Estado } from '../types'\n\n"
      "export const ESTADOS: Estado[] = " + json.dumps(lista, ensure_ascii=False, indent=2) + "\n")
open("src/data/estados.ts", "w", encoding="utf-8").write(ts)
print(f"{len(lista)} estados, {sum(x['municipios'] for x in lista)} municípios")
