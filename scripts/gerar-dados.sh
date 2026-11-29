#!/usr/bin/env bash
# Gera todos os dados geográficos do site a partir de fontes públicas.
# Rodar no Linux/macOS/WSL/Git Bash:  bash scripts/gerar-dados.sh
#
# Fontes:
#   - Malha municipal IBGE 2010, detalhada (GeoJSON): https://github.com/tbrugz/geodata-br
#   - Malha municipal IBGE mais nova, para 6 cidades instaladas após 2010: pacote npm "ibge-cidades-com-poligonos"
#   - Lista de municípios (códigos IBGE, coordenadas): https://github.com/kelvins/municipios-brasileiros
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
mkdir -p "$TMP/pacote" && (cd "$TMP/pacote" && npm pack ibge-cidades-com-poligonos@1.0.0 >/dev/null && tar xzf ibge-cidades-com-poligonos-1.0.0.tgz)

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
echo "OK: dados gerados."
