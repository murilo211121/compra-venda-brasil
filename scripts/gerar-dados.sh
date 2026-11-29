#!/usr/bin/env bash
# Gera os dados geográficos usados pelo site a partir de fontes públicas.
#
# Fontes:
#   - Malha municipal (IBGE) em GeoJSON: https://github.com/tbrugz/geodata-br
#   - Lista de municípios com códigos IBGE e coordenadas: https://github.com/kelvins/municipios-brasileiros
#
# Saídas:
#   public/data/estados.geojson  -> limites dos 27 estados (dissolvidos a partir dos municípios, simplificados)
#   src/data/estados.ts          -> metadados (sigla, nome, região, nº de municípios, ponto do rótulo, bbox)
#
# Requisitos: Node (npx baixa o mapshaper, MIT) e Python 3.
set -euo pipefail
cd "$(dirname "$0")/.."
TMP=$(mktemp -d)
trap 'rm -rf "$TMP"' EXIT

curl -sSL -o "$TMP/mun.json" https://raw.githubusercontent.com/tbrugz/geodata-br/master/geojson/geojs-100-mun.json
curl -sSL -o "$TMP/municipios.json" https://raw.githubusercontent.com/kelvins/municipios-brasileiros/main/json/municipios.json

npx -y mapshaper@0.6 "$TMP/mun.json" \
  -each 'uf=id.substring(0,2)' -dissolve uf -clean -simplify 6% keep-shapes \
  -o format=geojson precision=0.0001 "$TMP/estados_raw.json"
npx -y mapshaper@0.6 "$TMP/estados_raw.json" -points inner -o format=geojson precision=0.001 "$TMP/pontos.json"

python3 scripts/montar-estados.py "$TMP"
echo "OK: dados gerados."
