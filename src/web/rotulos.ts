import type { Aviso } from '../core/cobertura.ts'
import type { CampoRegra } from '../core/impacto.ts'
import type { Campo, Canal, Faixa, Final, Frete, Regra } from '../core/tipos.ts'
import { dinheiro } from './kit/formato.ts'

const fmt = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 2 })
export const bps = (n: number) => `${fmt.format(n / 100)}%`
/** "18,5" ou "18,5%" para pontos-base; NaN se não for percentual. */
export const lerBps = (t: string) => {
  const s = t.trim().replace(/\s*%$/, '')
  return /^\d{1,2}(,\d{1,2})?$/.test(s) ? Math.round(Number(s.replace(',', '.')) * 100) : NaN
}

export const CAMPO: Record<CampoRegra, string> = {
  margem: 'Margem', comissao: 'Comissão', frete: 'Frete', imposto: 'Imposto', final: 'Final',
  nome: 'Nome', prioridade: 'Prioridade', ativa: 'Ligada', canal: 'Canal', categoria: 'Categoria', sku: 'Produto',
}
export const FINAL: Record<Final, string> = { centavo: 'Sem arredondar', '00': ',00', '90': ',90', '99': ',99', '9,90': '9,90' }

const faixa = (f: Faixa) => `${bps(f.bps)}${f.tarifa ? ` + ${dinheiro(f.tarifa)}` : ''}`
export const verFaixas = (fs: Faixa[]) => fs.map((f) => (f.abaixoDe === null ? `${faixa(f)}${fs.length > 1 ? ' acima' : ''}` : `${faixa(f)} abaixo de ${dinheiro(f.abaixoDe)}`)).join('; ')
export const verFrete = (f: Frete) => (!f.valor ? 'Sem frete' : `${dinheiro(f.valor)}${f.aPartirDe ? ` a partir de ${dinheiro(f.aPartirDe)}` : ''}`)

export function verValor(campo: CampoRegra, v: unknown, canais: Canal[]): string {
  if (v === null || v === undefined) return campo === 'canal' || campo === 'categoria' || campo === 'sku' ? 'Todos' : 'Herda'
  switch (campo) {
    case 'margem': case 'imposto': return bps(v as number)
    case 'comissao': return verFaixas(v as Faixa[])
    case 'frete': return verFrete(v as Frete)
    case 'final': return FINAL[v as Final]
    case 'ativa': return v ? 'Sim' : 'Não'
    case 'canal': return canais.find((c) => c.id === v)?.nome ?? String(v)
    default: return String(v)
  }
}
export const resumoCampo = (r: Regra, campo: Campo, canais: Canal[]) =>
  campo === 'comissao' && r.parametros.comissao!.length > 1 ? `${r.parametros.comissao!.length} faixas` : verValor(campo, r.parametros[campo], canais)

export const escopo = (r: Pick<Regra, 'canal' | 'categoria' | 'sku'>, canais: Canal[]) =>
  [r.sku ?? r.categoria, r.canal && verValor('canal', r.canal, canais)].filter(Boolean).join(' · ') || 'Tudo'

export function textoAviso(a: Aviso, regras: Pick<Regra, 'id' | 'nome'>[]) {
  if (a.tipo === 'sem_alvo') return 'Nenhum produto neste escopo'
  const por = a.por.map((id) => `“${regras.find((r) => r.id === id)?.nome ?? 'esta regra'}”`).join(', ')
  return a.tipo === 'encoberta' ? `Nunca vale: ${por} decide antes` : `${a.campos.map((c) => CAMPO[c]).join(', ')} nunca vale: ${por} decide antes`
}
export const SELO_AVISO = { encoberta: 'Encoberta', parcial: 'Parcial', sem_alvo: 'Sem alvo' } as const
/** Campo com texto inválido vira NaN; serve para um valor solto ou para um objeto inteiro. */
export const temNaN = (v: unknown): boolean => (typeof v === 'number' ? Number.isNaN(v) : !!v && typeof v === 'object' && Object.values(v).some(temNaN))
