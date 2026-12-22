import { completo, ordenar, resolverParametros } from './escopo.ts'
import { compor, resolver } from './preco.ts'
import { CAMPOS, type Campo, type Canal, type Produto, type Regra } from './tipos.ts'

export interface PrecoCalculado {
  sku: string; canal: string; custo: number
  preco: number | null; lucro: number | null; margem: number | null
  situacao: 'exata' | 'folga' | 'sem_solucao' | 'incompleta'
}
export interface Diferenca { sku: string; canal: string; antes: PrecoCalculado | null; depois: PrecoCalculado; delta: number | null }
export interface Resumo { avaliados: number; mudam: number; sobem: number; descem: number; perdemPreco: number; ganhamPreco: number; variacaoMedia: number }

export function calcularPrecos(regras: Regra[], produtos: Produto[], canais: Canal[]): PrecoCalculado[] {
  const ordenadas = ordenar(regras)
  return produtos.flatMap((p) => canais.map((c): PrecoCalculado => {
    const base = { sku: p.sku, canal: c.id, custo: p.custo }
    const vazio = { ...base, preco: null, lucro: null, margem: null }
    const { parametros } = resolverParametros(ordenadas, p, c.id)
    if (!completo(parametros)) return { ...vazio, situacao: 'incompleta' }
    const r = resolver(p.custo, parametros)
    if (r.preco === null) return { ...vazio, situacao: 'sem_solucao' }
    const { lucro, margem } = compor(p.custo, parametros, r.preco)
    return { ...base, preco: r.preco, lucro, margem, situacao: r.situacao }
  }))
}

/** Linhas em que preço ou margem mudou, da maior variação para a menor; quem perde o preço vem antes. */
export function compararPrecos(antes: PrecoCalculado[], depois: PrecoCalculado[]): { linhas: Diferenca[]; resumo: Resumo } {
  const mapa = new Map(antes.map((a) => [`${a.canal}|${a.sku}`, a]))
  const linhas: Diferenca[] = []
  for (const d of depois) {
    const a = mapa.get(`${d.canal}|${d.sku}`) ?? null
    if (a && a.preco === d.preco && a.margem === d.margem && a.situacao === d.situacao) continue
    linhas.push({ sku: d.sku, canal: d.canal, antes: a, depois: d, delta: a?.preco && d.preco ? d.preco / a.preco - 1 : null })
  }
  const perde = (l: Diferenca) => !!l.antes?.preco && !l.depois.preco
  const peso = (l: Diferenca) => (perde(l) ? Infinity : Math.abs(l.delta ?? 0))
  linhas.sort((x, y) => (peso(x) === peso(y) ? 0 : peso(y) - peso(x)) || x.sku.localeCompare(y.sku) || x.canal.localeCompare(y.canal))
  const deltas = linhas.flatMap((l) => (l.delta ? [l.delta] : []))
  return {
    linhas,
    resumo: {
      avaliados: depois.length,
      mudam: linhas.filter((l) => (l.antes?.preco ?? null) !== l.depois.preco).length,
      sobem: deltas.filter((d) => d > 0).length,
      descem: deltas.filter((d) => d < 0).length,
      perdemPreco: linhas.filter(perde).length,
      ganhamPreco: linhas.filter((l) => !l.antes?.preco && l.depois.preco).length,
      variacaoMedia: deltas.length ? deltas.reduce((s, d) => s + d, 0) / deltas.length : 0,
    },
  }
}

export type CampoRegra = 'nome' | 'prioridade' | 'ativa' | 'canal' | 'categoria' | 'sku' | Campo
export interface MudancaRegra { id: number; nome: string; tipo: 'nova' | 'alterada' | 'removida'; campos: { campo: CampoRegra; antes: unknown; depois: unknown }[] }

const RAIZ = ['nome', 'prioridade', 'ativa', 'canal', 'categoria', 'sku'] as const
const valor = (r: Regra | undefined, c: CampoRegra): unknown =>
  r === undefined ? null : ((RAIZ as readonly string[]).includes(c) ? r[c as (typeof RAIZ)[number]] : r.parametros[c as Campo]) ?? null

const igual = (a: unknown, b: unknown): boolean => {
  if (a === b) return true
  if (typeof a !== 'object' || typeof b !== 'object' || !a || !b) return false
  const chaves = Object.keys(a)
  return chaves.length === Object.keys(b).length && chaves.every((k) => igual((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k]))
}

export function compararRegras(antes: Regra[], depois: Regra[]): MudancaRegra[] {
  const ids = [...new Set([...antes, ...depois].map((r) => r.id))].sort((a, b) => a - b)
  return ids.flatMap((id): MudancaRegra[] => {
    const a = antes.find((r) => r.id === id)
    const d = depois.find((r) => r.id === id)
    const campos = [...RAIZ, ...CAMPOS]
      .map((campo) => ({ campo, antes: valor(a, campo), depois: valor(d, campo) }))
      .filter((c) => !igual(c.antes, c.depois))
    if (!campos.length) return []
    return [{ id, nome: (d ?? a)!.nome, tipo: !a ? 'nova' : !d ? 'removida' : 'alterada', campos }]
  })
}
