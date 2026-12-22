import { describe, expect, test } from 'vitest'
import { conferirCobertura } from '../src/core/cobertura.ts'
import { ordenar, resolverParametros } from '../src/core/escopo.ts'
import { calcularPrecos, compararPrecos, compararRegras } from '../src/core/impacto.ts'
import type { Parametros, Regra } from '../src/core/tipos.ts'

const tudo: Parametros = { margem: 2000, imposto: 1000, comissao: [{ abaixoDe: null, bps: 1000, tarifa: 0 }], frete: { valor: 0, aPartirDe: 0 }, final: 'centavo' }
const regra = (id: number, resto: Partial<Regra> = {}): Regra => ({ id, nome: `R${id}`, prioridade: 0, ativa: true, canal: null, categoria: null, sku: null, parametros: tudo, ...resto })
const produtos = [{ sku: 'A', nome: 'Alicate', categoria: 'Corte', custo: 6000 }, { sku: 'B', nome: 'Trena', categoria: 'Medição', custo: 1200 }]
const canais = [{ id: 'x', nome: 'X' }, { id: 'y', nome: 'Y' }]

describe('qual regra vale', () => {
  test('prioridade vence especificidade; empate vai para o escopo mais específico e depois para a mais antiga', () => {
    const rs = [regra(1), regra(2, { canal: 'x' }), regra(3, { sku: 'A' }), regra(4, { categoria: 'Corte', canal: 'x' }), regra(5, { prioridade: 1 }), regra(6)]
    expect(ordenar(rs).map((r) => r.id)).toEqual([5, 3, 4, 2, 1, 6])
  })
  test('cada parâmetro vem da primeira regra que o define', () => {
    const rs = ordenar([regra(1), regra(2, { prioridade: 5, categoria: 'Corte', parametros: { margem: 3000 } }), regra(3, { prioridade: 9, canal: 'y', parametros: { margem: 0, imposto: 0 } })])
    expect(resolverParametros(rs, produtos[0]!, 'x')).toMatchObject({ parametros: { margem: 3000, imposto: 1000 }, origem: { margem: 2, imposto: 1 }, faltando: [] })
    expect(resolverParametros(rs, produtos[0]!, 'y').origem).toMatchObject({ margem: 3, imposto: 3, final: 1 })
    expect(resolverParametros(rs, produtos[1]!, 'x').origem.margem).toBe(1)
  })
  test('zero é valor, não ausência; regra desligada não conta', () => {
    const rs = ordenar([regra(1), regra(2, { prioridade: 1, parametros: { margem: 0 } }), regra(3, { prioridade: 2, ativa: false })])
    expect(resolverParametros(rs, produtos[0]!, 'x').parametros.margem).toBe(0)
  })
  test('lista o que nenhuma regra define', () => {
    expect(resolverParametros([regra(1, { parametros: { margem: 1 } })], produtos[0]!, 'x').faltando).toEqual(['comissao', 'frete', 'imposto', 'final'])
  })
})

describe('cobertura', () => {
  const avisos = (rs: Regra[]) => conferirCobertura(rs, produtos, canais).avisos
  test('regra mais específica com prioridade menor fica encoberta', () => {
    expect(avisos([regra(1), regra(2, { prioridade: 10, categoria: 'Corte', parametros: { margem: 1 } }), regra(3, { prioridade: 5, sku: 'A', canal: 'x', parametros: { margem: 2 } })]))
      .toEqual([{ regra: 3, tipo: 'encoberta', campos: ['margem'], por: [2] }])
  })
  test('encoberta pela soma de várias, sem que uma sozinha a cubra', () => {
    const [a] = avisos([regra(1), regra(2, { prioridade: 5, categoria: 'Corte', parametros: { margem: 1 } }), regra(3, { prioridade: 9, canal: 'x', parametros: { margem: 2 } }), regra(4, { prioridade: 9, canal: 'y', parametros: { margem: 2 } })])
    expect(a).toMatchObject({ regra: 2, tipo: 'encoberta', por: [3, 4] })
  })
  test('parcial quando só algum campo nunca vale', () => {
    expect(avisos([regra(1), regra(2, { prioridade: 1, parametros: { final: '90' } })])).toEqual([{ regra: 1, tipo: 'parcial', campos: ['final'], por: [2] }])
  })
  test('sem alvo; desligada não gera aviso nem encobre', () => {
    expect(avisos([regra(1), regra(2, { categoria: 'Pintura' }), regra(3, { prioridade: 9, ativa: false })])).toMatchObject([{ regra: 2, tipo: 'sem_alvo' }])
  })
  test('basta vencer em um produto para não ser encoberta', () => {
    const r = conferirCobertura([regra(1), regra(2, { prioridade: 1, sku: 'A' })], produtos, canais)
    expect(r.avisos).toEqual([])
    expect(r.alcance).toEqual({ 1: 4, 2: 2 })
  })
})

describe('impacto', () => {
  test('só lista o que muda, com a variação', () => {
    const antes = calcularPrecos([regra(1)], produtos, canais)
    const depois = calcularPrecos([regra(1), regra(2, { prioridade: 1, sku: 'A', canal: 'x', parametros: { margem: 3000 } })], produtos, canais)
    const { linhas, resumo } = compararPrecos(antes, depois)
    expect(linhas).toHaveLength(1)
    expect(linhas[0]!.delta).toBeCloseTo(0.2)
    expect(resumo).toMatchObject({ avaliados: 4, mudam: 1, sobem: 1, descem: 0, perdemPreco: 0 })
  })
  test('quem perde o preço vem primeiro; ganhar preço é contado à parte', () => {
    const bom = calcularPrecos([regra(1)], produtos, canais)
    const ruim = calcularPrecos([regra(1, { parametros: { ...tudo, margem: 1000 } }), regra(2, { prioridade: 1, sku: 'B', canal: 'y', parametros: { margem: 8000 } })], produtos, canais)
    const ida = compararPrecos(bom, ruim)
    expect(ida.linhas[0]).toMatchObject({ sku: 'B', canal: 'y', delta: null, depois: { situacao: 'sem_solucao', preco: null } })
    expect(ida.resumo).toMatchObject({ perdemPreco: 1, descem: 3 })
    expect(compararPrecos(ruim, bom).resumo.ganhamPreco).toBe(1)
  })
  test('margem que muda com o preço parado aparece na lista, mas não conta como preço mudado', () => {
    const antes = calcularPrecos([regra(1, { parametros: { ...tudo, final: '90' } })], produtos, canais)
    const depois = calcularPrecos([regra(1, { parametros: { ...tudo, final: '90' } })], produtos.map((p) => ({ ...p, custo: p.custo - 1 })), canais)
    const { linhas, resumo } = compararPrecos(antes, depois)
    expect(linhas.length).toBeGreaterThan(0)
    expect(resumo).toMatchObject({ mudam: 0, sobem: 0, descem: 0, variacaoMedia: 0 })
  })
  test('sem regra que complete os parâmetros, o preço fica incompleto', () => {
    expect(calcularPrecos([], produtos, canais).every((p) => p.situacao === 'incompleta' && p.preco === null)).toBe(true)
  })
  test('diferença entre conjuntos de regras', () => {
    const d = compararRegras([regra(1), regra(2)], [regra(1, { parametros: { ...tudo, margem: 2500 } }), regra(3)])
    expect(d.map((x) => [x.id, x.tipo])).toEqual([[1, 'alterada'], [2, 'removida'], [3, 'nova']])
    expect(d[0]!.campos).toEqual([{ campo: 'margem', antes: 2000, depois: 2500 }])
    expect(compararRegras([regra(1)], [structuredClone(regra(1))])).toEqual([])
  })
})
