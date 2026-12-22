import { describe, expect, test } from 'vitest'
import { arredondarCima, compor, defeitoFaixas, resolver, TETO, trechos } from '../src/core/preco.ts'
import { FINAIS, type Faixa, type Parametros } from '../src/core/tipos.ts'

const base: Parametros = { margem: 2000, imposto: 1000, comissao: [{ abaixoDe: null, bps: 1000, tarifa: 0 }], frete: { valor: 0, aPartirDe: 0 }, final: 'centavo' }
const com = (p: Partial<Parametros>) => ({ ...base, ...p })
const f = (abaixoDe: number | null, bps: number, tarifa = 0): Faixa => ({ abaixoDe, bps, tarifa })

describe('faixa única', () => {
  test('resolve a fórmula fechada', () => {
    const r = resolver(6000, base)
    expect(r).toMatchObject({ situacao: 'exata', preco: 10000 })
    expect(compor(6000, base, 10000)).toMatchObject({ comissao: 1000, imposto: 1000, lucro: 2000, margem: 2000 })
  })
  test('tarifa e frete entram no numerador', () => {
    expect(resolver(5000, com({ comissao: [f(null, 1000, 400)], frete: { valor: 600, aPartirDe: 0 } })).preco).toBe(10000)
  })
  test('arredonda para cima quando a conta não fecha em centavos', () => {
    expect(resolver(1000, com({ margem: 0, imposto: 0, comissao: [f(null, 3000)] })).preco).toBe(1429)
  })
  test('soma de 100% não tem solução; 99,99% passa do teto', () => {
    const cem = resolver(1000, com({ margem: 8000 }))
    expect(cem).toMatchObject({ situacao: 'sem_solucao', preco: null, escolhida: null, limiteMargem: 8000 })
    expect(cem.tentativas[0]!.situacao).toBe('impossivel')
    expect(resolver(20000, com({ margem: 7999 })).tentativas[0]!.situacao).toBe('passa')
  })
})

describe('comissão em faixas', () => {
  test('duas faixas consistentes: fica com o menor preço e mostra a outra', () => {
    const r = resolver(3980, com({ margem: 1800, imposto: 800, comissao: [f(7900, 1400, 650), f(null, 1400)], frete: { valor: 2190, aPartirDe: 7900 }, final: '90' }))
    expect(r).toMatchObject({ situacao: 'exata', preco: 7790, escolhida: 0 })
    expect(r.tentativas[1]).toMatchObject({ situacao: 'exata', preco: 10290 })
  })
  test('taxa cai no limite: nenhum preço dá a margem exata, o começo da faixa dá folga', () => {
    const p = com({ comissao: [f(5000, 2000), f(null, 1000)] })
    const r = resolver(2700, p)
    expect(r.tentativas.map((t) => t.situacao)).toEqual(['passa', 'folga'])
    expect(r).toMatchObject({ situacao: 'folga', preco: 5000 })
    expect(compor(2700, p, 5000).margem).toBeGreaterThan(p.margem)
  })
  test('o limite é exclusivo: preço igual a ele já paga a faixa de cima', () => {
    const p = com({ comissao: [f(5000, 1000), f(null, 2000)] })
    expect(compor(100, p, 4999).comissaoBps).toBe(1000)
    expect(compor(100, p, 5000).comissaoBps).toBe(2000)
    expect(resolver(3000, p).preco).toBe(6000)
  })
  test('arredondar empurra para a faixa seguinte e a conta é refeita lá', () => {
    const p = com({ comissao: [f(5000, 1000), f(null, 3000)], final: '99' })
    expect(resolver(2990, p).preco).toBe(4999)
    const r = resolver(2990, { ...p, final: '9,90' })
    expect(r.preco).toBe(4990)
    const s = resolver(2998, { ...p, final: '9,90' })
    expect(s.tentativas[0]).toMatchObject({ ideal: 4997, situacao: 'arredonda', preco: null })
    expect(s.preco).toBe(7990)
  })
  test('faixa de cima impossível não impede a de baixo', () => {
    const p = com({ comissao: [f(5000, 1000), f(null, 7000)] })
    expect(resolver(1200, p).preco).toBe(2000)
    expect(resolver(4000, p)).toMatchObject({ situacao: 'sem_solucao' })
  })
  test('frete a partir de um preço cria um trecho próprio', () => {
    const p = com({ comissao: [f(5000, 1000), f(null, 1000)], frete: { valor: 900, aPartirDe: 7000 } })
    expect(trechos(p).map((t) => [t.inicio, t.fim, t.frete])).toEqual([[1, 5000, 0], [5000, 7000, 0], [7000, TETO + 1, 900]])
  })
  test('corte repetido e frete zero não criam trecho vazio', () => {
    expect(trechos(com({ comissao: [f(7900, 1000), f(null, 1200)], frete: { valor: 500, aPartirDe: 7900 } }))).toHaveLength(2)
    expect(trechos(com({ frete: { valor: 0, aPartirDe: 7000 } }))).toHaveLength(1)
  })
})

test('final do preço', () => {
  expect(FINAIS.map((x) => arredondarCima(4712, x))).toEqual([4712, 4800, 4790, 4799, 4990])
  expect(FINAIS.map((x) => arredondarCima(4791, x))).toEqual([4791, 4800, 4890, 4799, 4990])
  expect(arredondarCima(4990, '9,90')).toBe(4990)
  expect(arredondarCima(4991, '9,90')).toBe(5990)
})

test('defeitos da tabela de faixas', () => {
  expect(defeitoFaixas([])).toMatch('ao menos uma')
  expect(defeitoFaixas([f(100, 1)])).toMatch('última')
  expect(defeitoFaixas([f(null, 1), f(null, 1)])).toMatch('Só a última')
  expect(defeitoFaixas([f(200, 1), f(200, 1), f(null, 1)])).toMatch('crescer')
  expect(defeitoFaixas([f(200, 1), f(300, 1), f(null, 1)])).toBeNull()
})

test('contra a busca exaustiva, em 600 cenários sorteados', () => {
  let s = 20260
  const sorteio = (min: number, max: number) => { s = (s * 48271) % 2147483647; return min + (s % (max - min + 1)) }
  const LIMITE = 40_000
  const vistas = new Set<string>()
  for (let n = 0; n < 600; n++) {
    const a = sorteio(500, 9000)
    const p: Parametros = {
      margem: sorteio(0, 4500), imposto: sorteio(0, 1500), final: FINAIS[sorteio(0, 4)]!,
      comissao: [f(a, sorteio(0, 4000), sorteio(0, 900)), f(a + sorteio(1, 9000), sorteio(0, 4000), sorteio(0, 900)), f(null, sorteio(0, 4000), sorteio(0, 900))],
      frete: { valor: sorteio(0, 2500), aPartirDe: sorteio(0, 15000) },
    }
    const custo = sorteio(100, 8000)
    let menor: number | null = null
    for (let preco = arredondarCima(1, p.final); preco <= LIMITE && menor === null; preco++) {
      if (arredondarCima(preco, p.final) !== preco) continue
      const faixa = p.comissao.find((x) => x.abaixoDe === null || preco < x.abaixoDe)!
      const fixo = custo + faixa.tarifa + (preco >= p.frete.aPartirDe ? p.frete.valor : 0)
      if (preco * (10000 - faixa.bps - p.imposto - p.margem) >= fixo * 10000) menor = preco
    }
    const r = resolver(custo, p)
    vistas.add(r.situacao)
    expect(r.preco !== null && r.preco <= LIMITE ? r.preco : null, JSON.stringify({ custo, p })).toBe(menor)
    if (r.preco) {
      const c = compor(custo, p, r.preco)
      expect(c.custo + c.frete + c.tarifa + c.comissao + c.imposto + c.lucro).toBe(r.preco)
      expect(c.lucro).toBeGreaterThanOrEqual(Math.floor((r.preco * p.margem) / 10000) - 1)
    }
  }
  expect(vistas).toContain('folga')
  expect(vistas).toContain('exata')
})
