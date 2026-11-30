#!/usr/bin/env node
// Adiciona um grupo em public/data/grupos.json — ferramenta do administrador.
//
// Interativo (pergunta tudo):
//   npm run grupo:adicionar
//
// Direto (bom para copiar da planilha de sugestões):
//   npm run grupo:adicionar -- --cidade "Curitiba PR" --nome "Compra e Venda Curitiba" --link "https://chat.whatsapp.com/XXXX"
//   opções extras: --categoria compra-e-venda  --descricao "texto"  --sim (não pede confirmação)
import { createInterface } from 'node:readline'
import { stdin, stdout, argv, exit } from 'node:process'
import {
  CATEGORIAS, buscarMunicipio, hoje, limparTexto, lerGrupos, lerMunicipios, normalizarLink, salvarGrupos, slug, validarBase,
} from './grupos-comum.mjs'

function lerArgs() {
  const a = {}
  for (let i = 2; i < argv.length; i++) {
    const k = argv[i]
    if (k === '--sim') a.sim = true
    else if (k.startsWith('--')) a[k.slice(2)] = argv[++i] ?? ''
  }
  return a
}

const args = lerArgs()
// Fila de linhas: funciona tanto digitando quanto com entrada colada/redirecionada
const rl = createInterface({ input: stdin, terminal: false })
const linhas = []
const esperando = []
let fim = false
rl.on('line', (l) => (esperando.length ? esperando.shift()(l) : linhas.push(l)))
rl.on('close', () => {
  fim = true
  while (esperando.length) esperando.shift()(null)
})
const proximaLinha = () => (linhas.length ? Promise.resolve(linhas.shift()) : fim ? Promise.resolve(null) : new Promise((r) => esperando.push(r)))
const perguntar = async (texto, padrao) => {
  stdout.write(padrao ? `${texto} [${padrao}]: ` : `${texto}: `)
  const l = await proximaLinha()
  if (l === null) sair('\nCancelado.')
  return l.trim() || padrao || ''
}
const sair = (msg, codigo = 1) => {
  console.log(msg)
  rl.close()
  exit(codigo)
}

const municipios = lerMunicipios()
const base = lerGrupos()

// 1) Cidade
let cidade = null
let termo = args.cidade
while (!cidade) {
  termo ??= await perguntar('Cidade (ex.: Curitiba PR)')
  if (!termo) sair('Cancelado.')
  const achados = buscarMunicipio(municipios, termo)
  termo = undefined
  if (achados.length === 0) {
    console.log('  Nenhuma cidade encontrada. Tente de novo (pode incluir a UF: "Toledo PR").')
    if (args.cidade) sair('')
  } else if (achados.length === 1) {
    cidade = achados[0]
  } else {
    if (args.cidade && args.sim) sair(`  "${args.cidade}" é ambíguo (${achados.length} cidades). Inclua a UF.`)
    achados.slice(0, 10).forEach((m, i) => console.log(`  ${i + 1}) ${m.nome} - ${m.uf}`))
    if (achados.length > 10) console.log(`  ... e mais ${achados.length - 10}. Seja mais específico.`)
    const n = Number(await perguntar('Número da cidade'))
    cidade = achados[n - 1] ?? null
  }
}
console.log(`  -> ${cidade.nome} - ${cidade.uf} (IBGE ${cidade.codigo})`)

// 2) Link
let link = null
let entradaLink = args.link
while (!link) {
  entradaLink ??= await perguntar('Link de convite do WhatsApp')
  link = normalizarLink(entradaLink)
  if (!link) {
    console.log('  Link inválido. Precisa ser um convite de grupo: https://chat.whatsapp.com/...')
    if (args.link) sair('')
    entradaLink = undefined
  }
}
const repetido = base.grupos.find((g) => g.link === link)
if (repetido) sair(`  Esse link já está cadastrado: "${repetido.nome}" (${repetido.municipio}-${repetido.uf}, ${repetido.status}).`)

// 3) Nome, categoria, descrição
let nome = limparTexto(args.nome ?? '', 80)
while (!nome) nome = limparTexto(await perguntar('Nome do grupo'), 80)
let categoria = args.categoria ?? (args.sim ? 'compra-e-venda' : await perguntar(`Categoria (${CATEGORIAS.join(', ')})`, 'compra-e-venda'))
if (!CATEGORIAS.includes(categoria)) sair(`  Categoria inválida: ${categoria}`)
const descricao = limparTexto(args.descricao ?? (args.sim ? '' : await perguntar('Descrição (opcional, Enter para pular)')), 200)

// 4) Confirmação e gravação
const prefixo = `${cidade.uf.toLowerCase()}-${slug(cidade.nome)}-`
const seq = base.grupos.filter((g) => g.id.startsWith(prefixo)).length + 1
const grupo = {
  id: `${prefixo}${String(seq).padStart(3, '0')}`,
  nome,
  municipioIbge: cidade.codigo,
  municipio: cidade.nome,
  uf: cidade.uf,
  categoria,
  link,
  ...(descricao ? { descricao } : {}),
  cadastradoEm: hoje(),
  status: 'ativo',
}
console.log('\n' + JSON.stringify(grupo, null, 2))
if (!args.sim) {
  const ok = (await perguntar('Salvar? (s/n)', 's')).toLowerCase()
  if (!ok.startsWith('s')) sair('Cancelado.', 0)
}
base.grupos.push({ ...grupo, origem: 'admin' })
// Adicionar manualmente um link bloqueado = desbloquear
if (base.bloqueados) base.bloqueados = base.bloqueados.filter((b) => b.link !== grupo.link)
const erros = validarBase(base, municipios)
if (erros.length) sair('Não salvei, a base ficaria inválida:\n- ' + erros.join('\n- '))
salvarGrupos(base)
rl.close()
console.log(`\nSalvo! ${base.grupos.length} grupos na base. Publique o site para aparecer online.`)
