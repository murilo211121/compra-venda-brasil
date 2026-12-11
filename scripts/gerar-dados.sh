#!/usr/bin/env bash
# Gera todos os dados geográficos do site a partir de fontes públicas.
# Rodar no Linux/macOS/WSL/Git Bash:  bash scripts/gerar-dados.sh
#
# Fontes:
#   - Malha municipal IBGE 2010, detalhada (GeoJSON): https://github.com/tbrugz/geodata-br
#   - Malha municipal IBGE mais nova, para 6 cidades instaladas após 2010: pacote npm "ibge-cidades-com-poligonos"
#   - Malha IBGE 2024 do MT (Boa Esperança do Norte, instalada em 2025), via geobr/Ipea: https://github.com/ipea/geobr
#   - Lista de municípios (códigos IBGE, coordenadas): https://github.com/kelvins/municipios-brasileiros
#
# A malha 2010 tem 46 municípios com anéis trocados (ilha como contorno e território como "buraco",
# ex.: Rio de Janeiro, Vitória, Ilhabela); scripts/consertar-aneis.py corrige antes de tudo.
#
# Saídas:
#   public/data/estados.geojson         limites dos 27 estados
#   public/data/municipios/<UF>.json    limites dos municípios de cada estado (TopoJSON, carregado sob demanda)
#   public/data/municipios.json         lista de todos os municípios (busca)
#   src/data/estados.ts                 metadados dos estados
#
# Requisitos: Node (npx baixa o mapshaper, licença MPL) e Python 3.
set -euo pipefail
cd "$(dirname "$0")/.."
TMP=$(mktemp -d)
trap 'rm -rf "$TMP"' EXIT
MS="npx -y mapshaper@0.6"

echo "1/6 Baixando fontes..."
curl -sSL -o "$TMP/mun2010.json" https://raw.githubusercontent.com/tbrugz/geodata-br/master/geojson/geojs-100-mun.json
curl -sSL -o "$TMP/municipios.json" https://raw.githubusercontent.com/kelvins/municipios-brasileiros/main/json/municipios.json
curl -sSL -o "$TMP/mt2024.gpkg" https://github.com/ipea/geobr/releases/download/v1.7.0/51municipality_2024_simplified.gpkg
mkdir -p "$TMP/pacote" && (cd "$TMP/pacote" && npm pack ibge-cidades-com-poligonos@1.0.0 >/dev/null && tar xzf ibge-cidades-com-poligonos-1.0.0.tgz)
python3 scripts/consertar-aneis.py "$TMP/mun2010.json" "$TMP/mun2010.json"

echo "2/6 Estados..."
$MS "$TMP/mun2010.json" -each 'uf=id.substring(0,2)' -dissolve uf -clean -simplify 6% keep-shapes \
  -o format=geojson precision=0.0001 "$TMP/estados_raw.json"
$MS "$TMP/estados_raw.json" -points inner -o format=geojson precision=0.001 "$TMP/pontos.json"
python3 scripts/montar-estados.py "$TMP"

echo "3/6 Encaixando cidades criadas após 2010..."
python3 scripts/montar-municipios.py preparar "$TMP"
# Recorta a área das cidades novas apenas dos municípios vizinhos (de onde foram desmembradas)
$MS "$TMP/vizinhos.json" -erase "$TMP/novos.json" -o "$TMP/vizinhos_rec.json"
$MS -i "$TMP/resto.json" "$TMP/vizinhos_rec.json" "$TMP/novos.json" combine-files -merge-layers force \
  -o format=geojson "$TMP/mesclado.json"

echo "4/6 Nomes e UFs..."
python3 scripts/montar-municipios.py juntar "$TMP"

echo "5/6 Simplificando e dividindo por estado (TopoJSON)..."
rm -rf public/data/municipios && mkdir -p public/data/municipios
$MS "$TMP/municipios_uf.json" -simplify 30% keep-shapes -split uf -each 'delete uf' \
  -o public/data/municipios/ format=topojson quantization=100000 singles

echo "6/6 Índice de busca..."
python3 scripts/montar-municipios.py indice "$TMP"
# Pontos internos de cada município (para sedes com coordenada errada ou colada na divisa)
mkdir -p "$TMP/pontos"
for f in public/data/municipios/*.json; do
  $MS "$f" -points inner -o format=geojson "$TMP/pontos/$(basename "$f")" 2>/dev/null
done
node scripts/ajustar-sedes.mjs "$TMP/pontos"
echo "OK: dados gerados."
