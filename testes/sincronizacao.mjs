// Teste do sincronizador de indicações (sem rede). Rode: node testes/sincronizacao.mjs
import assert from 'node:assert/strict'
import { sincronizar, lerCSV, lerCarimbo } from '../scripts/sincronizar-indicacoes.mjs'
import { lerMunicipios, validarBase } from '../scripts/grupos-comum.mjs'

const municipios = lerMunicipios()
const whats = {
  'https://chat.whatsapp.com/AAAAAAAAAAAAAAAAAAAAA1': '<meta property="og:title" content="Desapegos Capit&#227;o &amp; Região" />',
  'https://chat.whatsapp.com/BBBBBBBBBBBBBBBBBBBBB2': '<html>This invite link may have been reset</html>',
  'https://chat.whatsapp.com/CCCCCCCCCCCCCCCCCCCCC3': '<meta property="og:title" content="WhatsApp Group Invite" />',
}
const buscar = async (url) => {
  if (url.includes('DDDD')) throw new Error('rede fora')
  return { text: async () => whats[url] ?? '' }
}
const csv = [
  'Carimbo de data/hora,Tipo,Cidade,UF,IBGE,Link',
  '29/11/2026 10:00:00,Indicação de grupo,Curitiba,PR,4106902,https://chat.whatsapp.com/ZZZZZZZZZZZZZZZZZZZZZ9',  // antiga: já processada
  '30/11/2026 01:00:00,Indicação de grupo,Capitão de Campos,PI,2202406,https://chat.whatsapp.com/AAAAAAAAAAAAAAAAAAAAA1?mode=ems_copy_t',
  '30/11/2026 01:01:00,Indicação de grupo,Curitiba,PR,4106902,https://chat.whatsapp.com/BBBBBBBBBBBBBBBBBBBBB2',      // expirado
  '30/11/2026 01:02:00,Pedido de grupo,Toledo,PR,4127700,',                                                       // pedido: ignora
  '30/11/2026 01:03:00,Indicação de grupo,"Olho d\'Água Grande, AL",AL,2705903,https://wa.me/5582999',            // link inválido
  '30/11/2026 01:04:00,Indicação de grupo,Joinville,SC,4209102,https://chat.whatsapp.com/CCCCCCCCCCCCCCCCCCCCC3', // nome genérico
  '30/11/2026 01:05:00,Indicação de grupo,Joinville,SC,4209102,https://chat.whatsapp.com/DDDDDDDDDDDDDDDDDDDDD4', // rede fora
  '30/11/2026 01:06:00,Indicação de grupo,Cidade Inventada,XX,9999999,https://chat.whatsapp.com/EEEEEEEEEEEEEEEEEEEEE5',
  '30/11/2026 01:07:00,Indicação de grupo,Curitiba,PR,4106902,https://chat.whatsapp.com/JaExisteJaExisteJaExis',   // duplicado
  '30/11/2026 01:08:00,Indicação de grupo,Curitiba,PR,4106902,https://chat.whatsapp.com/BloqueadoBloqueadoBloq',   // bloqueado
  '30/11/2026 01:09:00,Indicação de grupo,Toledo,PR,,https://chat.whatsapp.com/SemCodigoSemCodigoSemCo',          // sem IBGE: acha por nome+UF
].join('\n')
const base = {
  versao: 1, atualizadoEm: '2026-11-29', sincronizadoAte: new Date(lerCarimbo('29/11/2026 12:00:00')).toISOString(),
  grupos: [{ id: 'pr-curitiba-001', nome: 'X', municipioIbge: 4106902, municipio: 'Curitiba', uf: 'PR', categoria: 'compra-e-venda',
    link: 'https://chat.whatsapp.com/JaExisteJaExisteJaExis', cadastradoEm: '2026-11-20', status: 'ativo' }],
  bloqueados: [{ link: 'https://chat.whatsapp.com/BloqueadoBloqueadoBloq', em: '2026-11-29' }],
}

assert.equal(lerCSV('a,"b,c",d\n"x ""y""",2,3\n').length, 2)
assert.equal(lerCSV('a,"b\nc"\n')[0][1], 'b\nc')

const r = await sincronizar({ csv, base, municipios, buscar })
const resumo = r.novos.map((g) => `${g.id} | ${g.nome} | ${g.link} | ${g.verificado === false ? 'nao-verificado' : 'ok'}`)
console.log(resumo.join('\n'))
console.log(r.ignorados.map((i) => `ignorado: ${i.motivo}`).join('\n'))
assert.deepEqual(r.novos.map((g) => g.municipio), ['Capitão de Campos', 'Joinville', 'Joinville', 'Toledo'])
assert.equal(r.novos[0].nome, 'Desapegos Capitão & Região')
assert.equal(r.novos[0].link, 'https://chat.whatsapp.com/AAAAAAAAAAAAAAAAAAAAA1')
assert.equal(r.novos[1].nome, 'Grupo de compra e venda de Joinville')
assert.equal(r.novos[1].verificado, false)
assert.ok(r.novos.every((g) => g.origem === 'visitante' && g.status === 'ativo'))
assert.deepEqual(r.ignorados.map((i) => i.motivo).sort(), [
  'cidade não encontrada', 'convite expirado ou inexistente no WhatsApp', 'já cadastrado', 'link bloqueado pelo administrador', 'link inválido'].sort())
assert.deepEqual(validarBase(r.base, municipios), [])
assert.ok(r.base.sincronizadoAte > base.sincronizadoAte)

// Segunda rodada com a mesma planilha: nada muda
const r2 = await sincronizar({ csv, base: r.base, municipios, buscar })
assert.equal(r2.novos.length, 0)
assert.equal(r2.alterou, false)
console.log('\nOK: sincronização validada (', r.novos.length, 'novos,', r.ignorados.length, 'ignorados; 2ª rodada sem mudanças)')
