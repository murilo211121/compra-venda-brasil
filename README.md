# Compra & Venda Brasil

Mapa interativo do Brasil para encontrar grupos de WhatsApp de compra e venda por estado e cidade.
Feito para custar **R$ 0**: site estático, sem servidor, sem banco pago e sem API paga.

## Como rodar

```bash
npm install
npm run dev        # http://localhost:5173
npm run build      # gera a pasta dist/ (site pronto para publicar)
npm run preview    # testa o build em http://localhost:4173
```

## Arquitetura

| Parte | Escolha | Por quê |
|---|---|---|
| Interface | React 19 + Vite + TypeScript | Rápido, tipado, gera site estático |
| Mapa | MapLibre GL JS (BSD-3) | Open source, WebGL: aguenta os 5.570 municípios da Fase 3 com fluidez no celular |
| Mapa base | OpenFreeMap (estilo Positron) | Gratuito, sem chave de API, sem limite de visualizações, sem cadastro |
| Limites geográficos | GeoJSON derivado da malha do IBGE | Arquivo local em `public/data/`, não depende de API externa |
| Grupos | `public/data/grupos.json` | Sem backend no MVP; estrutura pronta para migrar para banco |
| Rotas | Hash (`#/pr`) | Funciona no GitHub Pages sem configuração de servidor; links compartilháveis |

Se o mapa base estiver fora do ar, o site continua funcionando com os estados sobre um fundo neutro.

### Pastas

```
public/data/estados.geojson   limites dos 27 estados (77 KB, ~23 KB comprimido)
public/data/grupos.json       base de grupos (fonte única dos links)
scripts/gerar-dados.sh        regenera os dados geográficos a partir das fontes públicas
src/components/               MapaBrasil, Painel, Busca, Sobre, Logo
src/data/estados.ts           metadados dos estados (gerado pelo script)
src/lib/grupos.ts             carga e validação dos grupos (só aceita links chat.whatsapp.com)
src/lib/rota.ts               rotas por hash
src/types.ts                  tipos (Estado, Grupo, BaseGrupos)
testes/navegador.py           teste ponta a ponta com Playwright (desktop + celular)
```

## Cadastro de grupos (a partir da Fase 4)

Edite `public/data/grupos.json`:

```json
{
  "versao": 1,
  "atualizadoEm": "2026-11-29",
  "grupos": [
    {
      "id": "pr-curitiba-001",
      "nome": "Compra e Venda Curitiba",
      "municipioIbge": 4106902,
      "municipio": "Curitiba",
      "uf": "PR",
      "categoria": "compra-e-venda",
      "link": "https://chat.whatsapp.com/CODIGODOCONVITE0000000",
      "descricao": "Opcional",
      "cadastradoEm": "2026-11-29",
      "status": "ativo"
    }
  ]
}
```

Registros com link inválido ou `status: "inativo"` são ignorados automaticamente.
Nomes e descrições são exibidos como texto puro (o React escapa HTML), nunca como código.

## Fontes de dados

- Malha municipal (IBGE) em GeoJSON: https://github.com/tbrugz/geodata-br
- Municípios com códigos IBGE e coordenadas: https://github.com/kelvins/municipios-brasileiros
- Mapa base: © OpenFreeMap, © OpenMapTiles, dados © colaboradores do OpenStreetMap

## Fases

- [x] Fase 1 — Estrutura (React + Vite + TS, organização, Git)
- [x] Fase 2 — Mapa do Brasil (estados clicáveis, zoom, voltar, busca por estado, rotas)
- [ ] Fase 3 — Municípios (limites por estado sob demanda, seleção, busca de cidades)
- [ ] Fase 4 — Grupos (dados, listagem, botão do WhatsApp)
- [ ] Fase 5 — Acabamento
- [ ] Fase 6 — Publicação gratuita
