/** Dinheiro em centavos inteiros; percentuais em pontos-base inteiros (1800 = 18%). */
export interface Faixa {
  /** Limite superior exclusivo; null na última faixa. */
  abaixoDe: number | null
  bps: number
  tarifa: number
}
/** Frete pago pelo vendedor, só a partir de certo preço (0 = sempre). */
export interface Frete { valor: number; aPartirDe: number }

export const FINAIS = ['centavo', '00', '90', '99', '9,90'] as const
export type Final = (typeof FINAIS)[number]

export interface Parametros {
  margem: number
  imposto: number
  comissao: Faixa[]
  frete: Frete
  final: Final
}
export type Campo = keyof Parametros
export const CAMPOS: readonly Campo[] = ['margem', 'comissao', 'frete', 'imposto', 'final']

export interface Regra {
  id: number
  nome: string
  prioridade: number
  ativa: boolean
  canal: string | null
  categoria: string | null
  sku: string | null
  /** Campo ausente é herdado da próxima regra que se aplica. */
  parametros: Partial<Parametros>
}
export interface Produto { sku: string; nome: string; categoria: string; custo: number }
export interface Canal { id: string; nome: string }
