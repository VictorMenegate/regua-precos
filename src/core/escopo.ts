import { CAMPOS, type Campo, type Parametros, type Produto, type Regra } from './tipos.ts'

export type Alvo = Pick<Produto, 'sku' | 'categoria'>
export type Origem = Partial<Record<Campo, number>>

export const especificidade = (r: Regra) => (r.sku ? 4 : 0) + (r.categoria ? 2 : 0) + (r.canal ? 1 : 0)

/** Ordem de decisão: maior prioridade, depois escopo mais específico, depois a regra mais antiga. */
export const ordenar = (regras: Regra[]) =>
  [...regras].sort((a, b) => b.prioridade - a.prioridade || especificidade(b) - especificidade(a) || a.id - b.id)

export const aplica = (r: Regra, alvo: Alvo, canal: string) =>
  r.ativa && (!r.canal || r.canal === canal) && (!r.categoria || r.categoria === alvo.categoria) && (!r.sku || r.sku === alvo.sku)

/** Cada parâmetro vem da primeira regra que o define. Espera a lista já ordenada. */
export function resolverParametros(ordenadas: Regra[], alvo: Alvo, canal: string) {
  const parametros: Partial<Parametros> = {}
  const origem: Origem = {}
  for (const r of ordenadas) {
    if (!aplica(r, alvo, canal)) continue
    for (const campo of CAMPOS) {
      if (origem[campo] !== undefined || r.parametros[campo] === undefined) continue
      Object.assign(parametros, { [campo]: r.parametros[campo] })
      origem[campo] = r.id
    }
  }
  return { parametros, origem, faltando: CAMPOS.filter((c) => origem[c] === undefined) }
}

export const completo = (p: Partial<Parametros>): p is Parametros => CAMPOS.every((c) => p[c] !== undefined)
