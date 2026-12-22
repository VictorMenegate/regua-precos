import type { Faixa, Final, Parametros } from './tipos.ts'

const CEM = 10_000
/** Preço máximo considerado (R$ 1 milhão). Margem que só fecha acima disso conta como sem solução. */
export const TETO = 100_000_000

/** Trecho de preços em que comissão, tarifa e frete não mudam. `fim` é exclusivo. */
export interface Trecho { inicio: number; fim: number; bps: number; tarifa: number; frete: number }

export type SituacaoTrecho =
  /** O preço ideal cai dentro do trecho. */
  | 'exata'
  /** O ideal fica abaixo do trecho: o começo dele já rende mais que o alvo. */
  | 'folga'
  /** O ideal fica acima do trecho, onde valem outras taxas. */
  | 'passa'
  /** Há ideal no trecho, mas o arredondamento o empurra para fora. */
  | 'arredonda'
  /** Comissão, imposto e margem somam 100% ou mais. */
  | 'impossivel'
export interface Tentativa extends Trecho { ideal: number | null; preco: number | null; situacao: SituacaoTrecho }

export interface Resultado {
  situacao: 'exata' | 'folga' | 'sem_solucao'
  preco: number | null
  tentativas: Tentativa[]
  escolhida: number | null
  /** A margem fica sempre abaixo disto, qualquer que seja o preço. */
  limiteMargem: number
}
export interface Composicao {
  preco: number; custo: number; frete: number; tarifa: number; comissao: number; imposto: number
  lucro: number; margem: number; comissaoBps: number
}

const GRADE: Record<Final, [passo: number, resto: number]> = {
  centavo: [1, 0], '00': [100, 0], '90': [100, 90], '99': [100, 99], '9,90': [1000, 990],
}
export function arredondarCima(preco: number, final: Final) {
  const [passo, resto] = GRADE[final]
  return preco + ((((resto - preco) % passo) + passo) % passo)
}

/** Devolve o defeito da tabela, ou null se ela cobre todos os preços sem buraco. */
export function defeitoFaixas(faixas: Faixa[]): string | null {
  if (!faixas.length) return 'A comissão precisa de ao menos uma faixa'
  if (faixas.at(-1)!.abaixoDe !== null) return 'A última faixa não pode ter limite'
  let anterior = 0
  for (const f of faixas.slice(0, -1)) {
    if (f.abaixoDe === null) return 'Só a última faixa fica sem limite'
    if (f.abaixoDe <= anterior) return 'Os limites das faixas precisam crescer'
    anterior = f.abaixoDe
  }
  return null
}

const taxas = (p: Parametros, preco: number) => {
  const faixa = p.comissao.find((f) => f.abaixoDe === null || preco < f.abaixoDe)!
  return { bps: faixa.bps, tarifa: faixa.tarifa, frete: preco >= p.frete.aPartirDe ? p.frete.valor : 0 }
}

export function trechos(p: Parametros): Trecho[] {
  const cortes = new Set([1])
  for (const f of p.comissao) if (f.abaixoDe !== null) cortes.add(f.abaixoDe)
  if (p.frete.valor > 0 && p.frete.aPartirDe > 0) cortes.add(p.frete.aPartirDe)
  const pontos = [...cortes].filter((c) => c <= TETO).sort((a, b) => a - b)
  return pontos.map((inicio, i) => ({ inicio, fim: pontos[i + 1] ?? TETO + 1, ...taxas(p, inicio) }))
}

/**
 * Menor preço, já no final pedido, cuja margem líquida atinge o alvo.
 * A margem depende da faixa e a faixa depende do preço. Dentro de um trecho as taxas são
 * constantes e a conta é linear; então resolve cada trecho e só aceita o preço que cai nele.
 */
export function resolver(custo: number, p: Parametros): Resultado {
  const lista = trechos(p)
  const tentativas = lista.map((t): Tentativa => {
    const sobra = CEM - t.bps - p.imposto - p.margem
    if (sobra <= 0) return { ...t, ideal: null, preco: null, situacao: 'impossivel' }
    const ideal = Math.ceil(((custo + t.tarifa + t.frete) * CEM) / sobra)
    if (ideal >= t.fim) return { ...t, ideal, preco: null, situacao: 'passa' }
    const preco = arredondarCima(Math.max(ideal, t.inicio), p.final)
    if (preco >= t.fim) return { ...t, ideal, preco: null, situacao: 'arredonda' }
    return { ...t, ideal, preco, situacao: ideal < t.inicio ? 'folga' : 'exata' }
  })
  const i = tentativas.findIndex((t) => t.preco !== null)
  const achada = tentativas[i]
  return {
    situacao: achada ? (achada.situacao as 'exata' | 'folga') : 'sem_solucao',
    preco: achada?.preco ?? null,
    tentativas,
    escolhida: achada ? i : null,
    limiteMargem: Math.max(...lista.map((t) => CEM - t.bps - p.imposto)),
  }
}

/** Abre um preço qualquer nas suas partes. O lucro é o resto, então a soma sempre fecha. */
export function compor(custo: number, p: Parametros, preco: number): Composicao {
  const t = taxas(p, preco)
  const comissao = Math.round((preco * t.bps) / CEM)
  const imposto = Math.round((preco * p.imposto) / CEM)
  const lucro = preco - custo - t.frete - t.tarifa - comissao - imposto
  return { preco, custo, frete: t.frete, tarifa: t.tarifa, comissao, imposto, lucro, margem: Math.round((lucro * CEM) / preco), comissaoBps: t.bps }
}
