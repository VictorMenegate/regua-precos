import type { Aviso } from '../core/cobertura.ts'
import type { Diferenca, MudancaRegra, Resumo } from '../core/impacto.ts'
import type { Canal, Parametros, Produto, Regra } from '../core/tipos.ts'

export interface EstadoApp {
  versao: number; regras: Regra[]; produtos: Produto[]; canais: Canal[]; categorias: string[]
  avisos: Aviso[]; alcance: Record<number, number>
}
export interface ImpactoApi { mudancas: MudancaRegra[]; linhas: Diferenca[]; resumo: Resumo; avisos: Aviso[] }
export interface VersaoApi { id: number; criada_em: string; autor: string; motivo: string; tipo: 'regra' | 'volta' | 'catalogo'; volta_a: number | null }
export interface RegraEditada extends Omit<Regra, 'id' | 'parametros'> { id: number | null; parametros: Partial<Parametros> }
export type Mudanca = { tipo: 'salvar'; regra: RegraEditada } | { tipo: 'excluir'; id: number } | { tipo: 'voltar'; versao: number }
export interface PropsTela { estado: EstadoApp; recarregar: () => Promise<void> }
