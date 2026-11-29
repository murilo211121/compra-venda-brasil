#!/usr/bin/env node
// Confere public/data/grupos.json. Roda sozinho antes de todo "npm run build",
// então uma base com erro nunca vai para o ar.
import { exit } from 'node:process'
import { lerGrupos, lerMunicipios, validarBase } from './grupos-comum.mjs'

let base
try {
  base = lerGrupos()
} catch (e) {
  console.error('grupos.json não é um JSON válido:', e.message)
  exit(1)
}
const erros = validarBase(base, lerMunicipios())
if (erros.length) {
  console.error(`grupos.json tem ${erros.length} problema(s):\n- ${erros.join('\n- ')}`)
  exit(1)
}
const ativos = base.grupos.filter((g) => g.status === 'ativo').length
console.log(`grupos.json OK: ${base.grupos.length} grupos (${ativos} ativos).`)
