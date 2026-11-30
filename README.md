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
| Limites geográficos | Malha municipal do IBGE (estados em GeoJSON, municípios em TopoJSON por estado) | Arquivos locais, carregados sob demanda; não depende de API externa |
| Grupos | `public/data/grupos.json` | Sem backend no MVP; estrutura pronta para migrar para banco |
| Rotas | Hash (`#/pr`) | Funciona no GitHub Pages sem configuração de servidor; links compartilháveis |

Se o mapa base estiver fora do ar, o site continua funcionando com os estados sobre um fundo neutro.

### Pastas

```
public/data/estados.geojson   limites dos 27 estados (77 KB, ~23 KB comprimido)
public/data/municipios/UF.json  limites dos municípios por estado (TopoJSON; MG, o maior, tem 95 KB comprimido)
public/data/municipios.json   lista das 5.571 cidades para a busca (100 KB comprimido)
public/data/grupos.json       base de grupos (fonte única dos links)
scripts/gerar-dados.sh        regenera os dados geográficos a partir das fontes públicas
scripts/adicionar-grupo.mjs   cadastro de grupos (administrador)
scripts/validar-grupos.mjs    validação da base (roda antes do build)
src/config.ts                 Google Form de sugestões e repositório usado pelo painel
src/admin/                    painel admin (admin.html)
src/components/               MapaBrasil, Painel, Busca, Sobre, Logo
src/data/estados.ts           metadados dos estados (gerado pelo script)
src/lib/grupos.ts             carga e validação dos grupos (só aceita links chat.whatsapp.com)
src/lib/rota.ts               rotas por hash
src/types.ts                  tipos (Estado, Grupo, BaseGrupos)
testes/navegador.py           teste ponta a ponta com Playwright (desktop + celular)
```

## Indicações publicadas automaticamente (sem aprovação)

Quando um visitante usa **Indicar** numa cidade, o grupo entra no mapa sozinho em até ~15 minutos:

```
Visitante indica  ->  planilha do Google Form  ->  GitHub (a cada 10 min) valida e confere no WhatsApp  ->  site publicado
```

O sincronizador (`scripts/sincronizar-indicacoes.mjs`, workflow `.github/workflows/sincronizar.yml`):
- lê só as linhas "Indicação de grupo" mais novas que a última leitura (`sincronizadoAte` no grupos.json);
- aceita apenas convites `chat.whatsapp.com`, cidade válida (código IBGE), sem duplicados;
- abre o convite no WhatsApp: se ele está expirado, ignora; se existe, usa o **nome real do grupo**;
  se o WhatsApp não responder, publica com nome genérico e marca "não verificado" no painel;
- limites por rodada: 40 grupos no total, 5 por cidade;
- ignora links da lista `bloqueados`.

**Você remove pelo painel admin:** "Excluir" tira o grupo e bloqueia o link, então ele não volta mesmo que alguém indique de novo.
A tela "Links bloqueados" permite desbloquear. O painel mostra os grupos que chegaram de visitantes e marca os não verificados.
Visitantes podem **denunciar** um grupo (motivo + link); a denúncia chega na planilha e no seu e-mail.

### Configurar a leitura da planilha (uma vez)

A planilha tem o contato das pessoas, então **não publique a aba de respostas**. Crie uma aba só com o necessário:

1. Na planilha das respostas, crie uma aba nova chamada `Publico`.
2. Na célula A1 dessa aba, cole (troque o nome da aba se a sua for diferente):
   `=QUERY('Respostas ao formulário 1'!A:F; "select A, B, C, D, E, F where B = 'Indicação de grupo'"; 1)`
   (colunas: carimbo, Tipo, Cidade, UF, IBGE, Link; sem Contato e Comentário)
3. Arquivo > Compartilhar > Publicar na Web > escolha a aba `Publico` e o formato **CSV** > Publicar. Copie o link.
4. Cole o link em `scripts/sincronizacao.json` (`"csvUrl"`).

Observações do GitHub: execuções agendadas podem atrasar alguns minutos em horários de pico; e, em repositórios
públicos sem nenhuma atividade por 60 dias, o GitHub desativa o agendamento (avisa por e-mail; basta reativar em Actions).

## Como os grupos entram no site

Só o administrador cadastra grupos. Na página de cada cidade, o visitante pode:
- **pedir um grupo** para a região ("Quero um grupo em Pescaria Brava"), com um comentário;
- **indicar um grupo** que já existe, colando o link de convite.

O formulário fica dentro do site e envia direto para um Google Form; as respostas caem na planilha do formulário.
Ele tem proteção contra robôs (campo invisível e tempo mínimo) e limite de 5 envios por hora por navegador.

```
Visitante pede/indica  ->  planilha do Google Form  ->  você revisa  ->  npm run grupo:adicionar  ->  git push
```

### Painel admin (online, funciona no celular)

Endereço: **https://murilo211121.github.io/compra-venda-brasil/admin.html**

- Pesquise a cidade, veja os grupos dela, adicione, edite, ative/desative ou exclua.
- "Todos os grupos" lista e filtra a base inteira; o menu tem atalho para as sugestões recebidas.
- Cada alteração vira um commit no GitHub e o site se atualiza sozinho em 1 a 2 minutos (o selo no topo mostra "Publicando…" / "Site atualizado").

**Segurança.** O site é estático, então quem autoriza a gravação é uma chave do GitHub (fine-grained token)
com acesso só a este repositório (Contents: Read and write; opcional Actions: Read-only).
Na primeira vez em cada aparelho você cola a chave e escolhe usuário e senha. A chave fica salva **apenas
naquele aparelho**, criptografada (AES-GCM, chave derivada da senha com PBKDF2 de 310 mil iterações); nunca vai para o código público.
Perdeu o aparelho? Revogue a chave em github.com → Settings → Developer settings → Personal access tokens.

### Adicionar um grupo pelo terminal (alternativa)

```powershell
npm run grupo:adicionar
```

O script pergunta cidade, link, nome, categoria e descrição. Ele:
- encontra a cidade pelo nome ("Toledo PR", "sao jose dos pinhais") ou pelo código IBGE;
- aceita o link como vem do WhatsApp (com `?mode=...`) e grava no formato oficial;
- recusa link repetido ou que não seja convite de grupo;
- remove HTML do nome e da descrição.

Também dá para passar tudo de uma vez (útil copiando da planilha):

```powershell
npm run grupo:adicionar -- --cidade "Curitiba PR" --nome "Compra e Venda Curitiba" --link "https://chat.whatsapp.com/CODIGO" --sim
```

Para **desativar** um grupo (link expirou, denúncia): em `public/data/grupos.json`, troque `"status": "ativo"` por `"inativo"`.
Para conferir a base: `npm run grupos:validar` (também roda sozinho antes de todo `npm run build` e bloqueia a publicação se houver erro).

### Formulário de sugestões (Google Forms, gratuito)

1. Em forms.google.com, crie um formulário em branco, por exemplo "Sugestões — Compra & Venda Brasil".
2. Crie 7 perguntas do tipo **Resposta curta** (só "Comentário" é **Parágrafo**), **nenhuma obrigatória e sem validação**
   (quem valida é o site; um pedido de grupo não tem link):
   Tipo, Cidade, UF, Código IBGE, Link do grupo, Comentário, Contato.
3. Em Configurações > Respostas, deixe **desligados** "Coletar endereços de e-mail" e "Limitar a 1 resposta"
   (os dois exigem login do Google e bloqueiam o envio pelo site).
4. Em Respostas, clique em "Vincular ao Planilhas".
5. No menu ⋮, use "Gerar link pré-preenchido". Escreva o próprio nome da pergunta em cada campo
   (Tipo = `TIPO`, Cidade = `CIDADE`...), clique em "Gerar link" e copie.
6. Desse link saem os valores de `src/config.ts`: o código entre `/d/e/` e `/viewform` é o `id`,
   e cada `entry.NNNN=TIPO`, `entry.NNNN=CIDADE`... é o código da pergunta correspondente.

Enquanto o formulário não estiver configurado, os botões de sugestão não aparecem para os visitantes.

### Estrutura de um grupo (`public/data/grupos.json`)

```json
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
```

O site ignora registros com link inválido ou `"status": "inativo"`, e mostra nome e descrição sempre como texto puro.

## Compartilhamento (campanha "coloque sua cidade no mapa")

- Botão de compartilhar no mapa do Brasil, em cada estado e em cada cidade. No celular abre o menu de compartilhar
  do aparelho; no computador, o WhatsApp. A mensagem muda se a cidade já tem grupos ou se ainda precisa de ajuda.
- Depois que alguém pede ou indica um grupo, o site convida a chamar os vizinhos.
- Cada estado e cidade tem um endereço curto com prévia própria no WhatsApp/Facebook
  (ex.: `/c/pr/curitiba/`, `/c/ba/`). Essas 5.598 páginas são geradas a cada build por `scripts/gerar-paginas.mjs`,
  com a quantidade atual de grupos, e levam ao mapa da cidade. O build também gera `sitemap.xml`
  (envie ao Google Search Console para as cidades aparecerem nas buscas).
- Imagens de prévia (1200×630) por estado em `public/og/`, geradas por `python3 scripts/gerar-imagens-og.py`.

## Publicação

O site é publicado no GitHub Pages pelo fluxo `.github/workflows/publicar.yml`: a cada envio para a branch `main`,
o GitHub instala, valida o `grupos.json`, faz o build e publica. Se a base de grupos tiver erro, nada é publicado.

Fluxo para adicionar grupos e publicar:

```powershell
npm run grupo:adicionar
git add public/data/grupos.json
git commit -m "Novo grupo"
git push
```

Em 1 a 2 minutos a versão nova está no ar.

## Fontes de dados

- Malha municipal IBGE 2010 (base, detalhada): https://github.com/tbrugz/geodata-br
- Malha municipal IBGE mais nova, para as 6 cidades instaladas após 2010: pacote npm `ibge-cidades-com-poligonos`
- Boa Esperança do Norte (MT), o município mais recente, ainda não tem demarcação nessas fontes: aparece como ponto no mapa
- Municípios com códigos IBGE e coordenadas: https://github.com/kelvins/municipios-brasileiros
- Mapa base: © OpenFreeMap, © OpenMapTiles, dados © colaboradores do OpenStreetMap

## Fases

- [x] Fase 1 — Estrutura (React + Vite + TS, organização, Git)
- [x] Fase 2 — Mapa do Brasil (estados clicáveis, zoom, voltar, busca por estado, rotas)
- [x] Fase 3 — Municípios (demarcação de todas as cidades, seleção, busca de cidades)
- [x] Fase 4 — Grupos (listagem, botão do WhatsApp, cadastro pelo administrador, sugestões via Google Form)
- [ ] Fase 5 — Acabamento
- [x] Fase 6 — Publicação gratuita (GitHub Pages, automática a cada envio para a branch main)
