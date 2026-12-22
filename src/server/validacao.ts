import { z } from 'zod'
import { pt } from 'zod/locales'
import { defeitoFaixas, TETO } from '../core/preco.ts'
import { FINAIS, type Parametros } from '../core/tipos.ts'

z.config(pt())

const valor = z.number().int().min(0).max(TETO)
const taxa = z.number().int().min(0).max(9000)
const faixas = z.array(z.strictObject({ abaixoDe: valor.min(1).nullable(), bps: taxa, tarifa: valor })).max(12)
  .superRefine((f, ctx) => { const d = defeitoFaixas(f); if (d) ctx.addIssue({ code: 'custom', message: d }) })

const parametros = z.strictObject({
  margem: taxa.optional(),
  imposto: taxa.optional(),
  comissao: faixas.optional(),
  frete: z.strictObject({ valor, aPartirDe: valor }).optional(),
  final: z.enum(FINAIS).optional(),
}).transform((p) => Object.fromEntries(Object.entries(p).filter(([, v]) => v !== undefined)) as Partial<Parametros>)

const regra = z.strictObject({
  id: z.number().int().positive().nullable(),
  nome: z.string().trim().min(2).max(60),
  prioridade: z.number().int().min(0).max(999),
  ativa: z.boolean(),
  canal: z.string().nullable(),
  categoria: z.string().nullable(),
  sku: z.string().nullable(),
  parametros,
})
  .refine((r) => !(r.sku && r.categoria), 'Escolha categoria ou produto, não os dois')
  .refine((r) => Object.keys(r.parametros).length > 0, 'A regra precisa definir ao menos um parâmetro')

export const mudanca = z.discriminatedUnion('tipo', [
  z.strictObject({ tipo: z.literal('salvar'), regra }),
  z.strictObject({ tipo: z.literal('excluir'), id: z.number().int().positive() }),
  z.strictObject({ tipo: z.literal('voltar'), versao: z.number().int().positive() }),
])
export type Mudanca = z.infer<typeof mudanca>

const autor = z.string().trim().min(2).max(60)
export const publicacao = z.strictObject({
  versaoBase: z.number().int(), mudanca, autor, motivo: z.string().trim().min(3).max(140), aceitarSemPreco: z.boolean().default(false),
})
export const simulacao = z.strictObject({ sku: z.string(), canal: z.string(), preco: valor.min(1).optional(), custo: valor.min(1).optional(), ajustes: parametros.default({}) })
const produto = { nome: z.string().trim().min(2).max(80), categoria: z.string(), custo: valor.min(1), autor }
export const produtoNovo = z.strictObject({ sku: z.string().trim().toUpperCase().regex(/^[A-Z0-9-]{3,20}$/, 'Use letras, números e hífen'), ...produto })
export const produtoEditado = z.strictObject(produto)
