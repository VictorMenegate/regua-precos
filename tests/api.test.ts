import { beforeEach, expect, test } from 'vitest'
import type { Aviso } from '../src/core/cobertura.ts'
import type { PrecoCalculado, Resumo } from '../src/core/impacto.ts'
import type { Produto, Regra } from '../src/core/tipos.ts'
import { createApp } from '../src/server/app.ts'
import { abrirNode } from '../src/server/db-node.ts'
import type { Db } from '../src/server/db.ts'
import { criarTabelas, semear } from '../src/server/schema.ts'

const AGORA = new Date('2026-03-10T15:00:00Z')
let db: Db
let app: ReturnType<typeof createApp>
beforeEach(() => { db = abrirNode(); criarTabelas(db); semear(db, AGORA); app = createApp(db, () => AGORA) })

async function pedir<T = { erro: string }>(url: string, corpo?: unknown, metodo = corpo === undefined ? 'GET' : 'POST') {
  const r = await app.request(url, { method: metodo, ...(corpo === undefined ? {} : { body: JSON.stringify(corpo) }) })
  return { status: r.status, corpo: (await r.json()) as T }
}
type EstadoApi = { versao: number; regras: Regra[]; produtos: Produto[]; avisos: Aviso[] }
const estado = async () => (await pedir<EstadoApi>('/api/estado')).corpo
const precos = async () => (await pedir<PrecoCalculado[]>('/api/precos')).corpo
const nova = (resto: object = {}) => ({ tipo: 'salvar', regra: { id: null, nome: 'Teste', prioridade: 50, ativa: true, canal: null, categoria: 'Corte', sku: null, parametros: { margem: 3000 }, ...resto } })
const publicar = (mudanca: unknown, resto: object = {}) => pedir<{ id: number; erro: string }>('/api/versoes', { versaoBase: 7, mudanca, autor: 'Ana', motivo: 'Teste de regra', ...resto })

test('semente: sete versões, uma regra encoberta, todos os preços resolvidos', async () => {
  const e = await estado()
  expect(e.versao).toBe(7)
  expect(e.avisos).toMatchObject([{ regra: 8, tipo: 'encoberta', por: [6] }])
  const p = await precos()
  expect(p).toHaveLength(e.produtos.length * 4)
  expect(p.every((x) => x.preco !== null)).toBe(true)
  expect(p.some((x) => x.situacao === 'folga')).toBe(true)
  semear(db, AGORA)
  expect((await estado()).versao).toBe(7)
})

test('simular com ajuste, preço livre e margem inalcançável', async () => {
  const s = { sku: 'FUR-013', canal: 'mercadao' }
  expect((await pedir('/api/simular', s)).corpo).toMatchObject({ resultado: { preco: 7790 }, origem: { margem: 1, comissao: 3 }, composicao: { preco: 7790 } })
  expect((await pedir('/api/simular', { ...s, preco: 8500 })).corpo).toMatchObject({ composicao: { preco: 8500, frete: 2190, tarifa: 0 } })
  expect((await pedir('/api/simular', { ...s, ajustes: { margem: 8000 } })).corpo).toMatchObject({ resultado: { situacao: 'sem_solucao' }, composicao: null })
  expect((await pedir('/api/simular', { ...s, sku: 'NADA' })).status).toBe(404)
  expect((await pedir('/api/simular', { ...s, canal: 'nada' })).status).toBe(404)
})

test('impacto não grava; publicar grava regra, preços e antes/depois', async () => {
  const antes = await precos()
  const i = await pedir<{ resumo: Resumo }>('/api/impacto', nova())
  expect(i.corpo.resumo).toMatchObject({ avaliados: 112, mudam: 24, sobem: 24 })
  expect((await estado()).versao).toBe(7)
  expect(await precos()).toEqual(antes)

  expect(await publicar(nova())).toEqual({ status: 201, corpo: { id: 8 } })
  const e = await estado()
  expect(e.regras[0]).toMatchObject({ id: 11, nome: 'Teste' })
  const d = (await pedir<{ versao: object; mudancas: object[]; resumo: Resumo }>('/api/versoes/8')).corpo
  expect(d).toMatchObject({ versao: { autor: 'Ana', criada_em: AGORA.toISOString() }, mudancas: [{ id: 11, tipo: 'nova' }], resumo: { mudam: 24 } })
  expect((await pedir<object[]>('/api/versoes')).corpo[0]).toMatchObject({ id: 8, mudaram: 24 })
})

test('voltar cria versão nova com o conteúdo antigo e preserva o histórico', async () => {
  const antes = await precos()
  await publicar(nova())
  const r = await publicar({ tipo: 'voltar', versao: 7 }, { versaoBase: 8 })
  expect(r.corpo.id).toBe(9)
  expect(await precos()).toEqual(antes)
  expect((await pedir('/api/versoes/9')).corpo).toMatchObject({ versao: { tipo: 'volta', volta_a: 7 }, mudancas: [{ id: 11, tipo: 'removida' }] })
  // O número da regra removida não volta a ser usado.
  await publicar(nova(), { versaoBase: 9 })
  expect((await estado()).regras[0]!.id).toBe(12)
})

test('conflitos e regras violadas', async () => {
  expect((await publicar(nova(), { versaoBase: 6 })).status).toBe(409)
  expect((await publicar({ tipo: 'voltar', versao: 7 })).status).toBe(409)
  expect((await publicar({ tipo: 'voltar', versao: 99 })).status).toBe(404)
  expect((await publicar({ tipo: 'excluir', id: 99 })).status).toBe(404)
  expect((await publicar(nova({ canal: 'nada' }))).status).toBe(422)
  expect((await estado()).versao).toBe(7)
})

test('perder preço exige confirmação', async () => {
  const m = nova({ parametros: { margem: 9000 } })
  const r = await publicar(m)
  expect(r.status).toBe(422)
  expect(r.corpo.erro).toMatch('sem solução')
  expect((await publicar(m, { aceitarSemPreco: true })).status).toBe(201)
  expect((await precos()).filter((p) => p.preco === null)).toHaveLength(24)
})

test('entrada inválida', async () => {
  const faixas = (...f: [number | null, number][]) => nova({ parametros: { comissao: f.map(([abaixoDe, bps]) => ({ abaixoDe, bps, tarifa: 0 })) } })
  for (const m of [nova({ parametros: {} }), nova({ sku: 'FUR-013' }), nova({ nome: ' ' }), nova({ parametros: { margem: 12.5 } }), faixas([5000, 1000]), faixas([5000, 1], [4000, 1], [null, 1])]) {
    expect((await pedir('/api/impacto', m)).status).toBe(400)
  }
  expect((await app.request('/api/impacto', { method: 'POST', body: '{' })).status).toBe(400)
  expect((await pedir('/api/nada')).status).toBe(404)
})

test('excluir a regra de base deixa preços sem parâmetros', async () => {
  const r = await pedir<{ resumo: Resumo }>('/api/impacto', { tipo: 'excluir', id: 1 })
  expect(r.corpo.resumo.perdemPreco).toBe(112)
})

test('custo novo vira versão e recalcula; mudar só o nome não', async () => {
  const p = { nome: 'Trena 5 m', categoria: 'Medição', custo: 1600, autor: 'Ana' }
  expect((await pedir('/api/produtos/MED-005', p, 'PUT')).corpo).toEqual({ versao: 8 })
  expect((await pedir('/api/versoes/8')).corpo).toMatchObject({ versao: { tipo: 'catalogo', motivo: 'Custo de MED-005' }, mudancas: [], resumo: { mudam: 4 } })
  expect((await pedir('/api/produtos/MED-005', { ...p, nome: 'Trena curta' }, 'PUT')).corpo).toEqual({ versao: 8 })
  expect((await pedir('/api/produtos/NADA', p, 'PUT')).status).toBe(404)
})

test('produto novo recebe preço em todos os canais; SKU repetido é conflito', async () => {
  const p = { sku: 'cor-900', nome: 'Arco de serra', categoria: 'Corte', custo: 2000, autor: 'Ana' }
  expect((await pedir('/api/produtos', p)).status).toBe(201)
  expect((await precos()).filter((x) => x.sku === 'COR-900' && x.preco)).toHaveLength(4)
  expect((await pedir('/api/produtos', p)).status).toBe(409)
  expect((await pedir('/api/produtos', { ...p, sku: 'X-1', categoria: 'Nada' })).status).toBe(422)
})
