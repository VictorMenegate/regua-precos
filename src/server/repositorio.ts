import { calcularPrecos, type PrecoCalculado } from '../core/impacto.ts'
import type { Canal, Faixa, Final, Parametros, Produto, Regra } from '../core/tipos.ts'
import type { Db } from './db.ts'

export type TipoVersao = 'regra' | 'volta' | 'catalogo'
export interface Versao { id: number; criada_em: string; autor: string; motivo: string; tipo: TipoVersao; volta_a: number | null }

interface LinhaRegra {
  id: number; nome: string; prioridade: number; ativa: number; canal_id: string | null; categoria: string | null; sku: string | null
  margem: number | null; imposto: number | null; comissao: string | null; frete_valor: number | null; frete_a_partir: number | null; final: Final | null
}

export const carregarCanais = (db: Db) => db.all<Canal>('SELECT id, nome FROM canal ORDER BY ordem')
export const carregarProdutos = (db: Db) => db.all<Produto>('SELECT sku, nome, categoria, custo FROM produto ORDER BY categoria, nome')
export const versaoAtual = (db: Db) => db.get<{ id: number | null }>('SELECT MAX(id) AS id FROM versao')?.id ?? 0

export function carregarRegras(db: Db, versao = versaoAtual(db)): Regra[] {
  return db.all<LinhaRegra>('SELECT * FROM regra WHERE versao_id = ? ORDER BY id', versao).map((l) => {
    const parametros: Partial<Parametros> = {}
    if (l.margem !== null) parametros.margem = l.margem
    if (l.imposto !== null) parametros.imposto = l.imposto
    if (l.comissao !== null) parametros.comissao = JSON.parse(l.comissao) as Faixa[]
    if (l.frete_valor !== null) parametros.frete = { valor: l.frete_valor, aPartirDe: l.frete_a_partir! }
    if (l.final !== null) parametros.final = l.final
    return { id: l.id, nome: l.nome, prioridade: l.prioridade, ativa: l.ativa === 1, canal: l.canal_id, categoria: l.categoria, sku: l.sku, parametros }
  })
}

export const carregarPrecos = (db: Db, versao = versaoAtual(db)) =>
  db.all<PrecoCalculado>('SELECT sku, canal_id AS canal, custo, preco, lucro, margem, situacao FROM preco WHERE versao_id = ?', versao)

/** Grava o conjunto inteiro como versão nova. Versão gravada nunca é alterada. */
export function publicar(db: Db, v: { regras: Regra[]; autor: string; motivo: string; tipo: TipoVersao; agora: Date; voltaA?: number }): number {
  return db.tx(() => {
    const { id } = db.run('INSERT INTO versao (criada_em, autor, motivo, tipo, volta_a) VALUES (?, ?, ?, ?, ?)',
      v.agora.toISOString(), v.autor, v.motivo, v.tipo, v.voltaA ?? null)
    for (const r of v.regras) {
      const p = r.parametros
      db.run('INSERT INTO regra VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)', id, r.id, r.nome, r.prioridade, r.ativa ? 1 : 0,
        r.canal, r.categoria, r.sku, p.margem ?? null, p.imposto ?? null, p.comissao ? JSON.stringify(p.comissao) : null,
        p.frete?.valor ?? null, p.frete?.aPartirDe ?? null, p.final ?? null)
    }
    for (const c of calcularPrecos(v.regras, carregarProdutos(db), carregarCanais(db))) {
      db.run('INSERT INTO preco VALUES (?, ?, ?, ?, ?, ?, ?, ?)', id, c.sku, c.canal, c.custo, c.preco, c.lucro, c.margem, c.situacao)
    }
    return id
  })
}
