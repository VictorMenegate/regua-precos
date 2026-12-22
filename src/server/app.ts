import { Hono } from 'hono'
import { conferirCobertura } from '../core/cobertura.ts'
import { completo, ordenar, resolverParametros } from '../core/escopo.ts'
import { calcularPrecos, compararPrecos, compararRegras } from '../core/impacto.ts'
import { compor, resolver } from '../core/preco.ts'
import type { Regra } from '../core/tipos.ts'
import type { Db } from './db.ts'
import { ErroDeRegra, tratarErros } from './erros.ts'
import { carregarCanais, carregarPrecos, carregarProdutos, carregarRegras, publicar, versaoAtual, type Versao } from './repositorio.ts'
import { mudanca, produtoEditado, produtoNovo, publicacao, simulacao, type Mudanca } from './validacao.ts'

export function createApp(db: Db, agora: () => Date = () => new Date()) {
  const app = new Hono()
  tratarErros(app)

  const categorias = () => db.all<{ nome: string }>('SELECT nome FROM categoria ORDER BY nome').map((c) => c.nome)
  const acharVersao = (id: number) => {
    const v = db.get<Versao>('SELECT * FROM versao WHERE id = ?', id)
    if (!v) throw new ErroDeRegra('Versão não encontrada', 404)
    return v
  }

  /** Conjunto de regras depois da mudança, sem gravar. */
  function aplicar(atuais: Regra[], m: Mudanca): Regra[] {
    if (m.tipo === 'voltar') return carregarRegras(db, acharVersao(m.versao).id)
    if (m.tipo === 'excluir') {
      if (!atuais.some((r) => r.id === m.id)) throw new ErroDeRegra('Regra não encontrada', 404)
      return atuais.filter((r) => r.id !== m.id)
    }
    const { id, ...dados } = m.regra
    if (dados.canal && !carregarCanais(db).some((c) => c.id === dados.canal)) throw new ErroDeRegra('Canal não existe')
    if (dados.categoria && !categorias().includes(dados.categoria)) throw new ErroDeRegra('Categoria não existe')
    if (dados.sku && !db.get('SELECT 1 FROM produto WHERE sku = ?', dados.sku)) throw new ErroDeRegra('Produto não existe')
    if (id === null) {
      // O número conta as versões antigas: reaproveitar o de uma regra excluída misturaria os históricos.
      const novo = db.get<{ id: number }>('SELECT COALESCE(MAX(id), 0) + 1 AS id FROM regra')!.id
      return [...atuais, { ...dados, id: novo }]
    }
    if (!atuais.some((r) => r.id === id)) throw new ErroDeRegra('Regra não encontrada', 404)
    return atuais.map((r) => (r.id === id ? { ...dados, id } : r))
  }

  function avaliar(m: Mudanca) {
    const atuais = carregarRegras(db)
    const regras = aplicar(atuais, m)
    const produtos = carregarProdutos(db)
    const canais = carregarCanais(db)
    const mudancas = compararRegras(atuais, regras)
    const impacto = compararPrecos(calcularPrecos(atuais, produtos, canais), calcularPrecos(regras, produtos, canais))
    return { regras, mudancas, ...impacto, avisos: conferirCobertura(regras, produtos, canais).avisos }
  }

  app.get('/api/estado', (c) => {
    const regras = ordenar(carregarRegras(db))
    const produtos = carregarProdutos(db)
    const canais = carregarCanais(db)
    return c.json({ versao: versaoAtual(db), regras, produtos, canais, categorias: categorias(), ...conferirCobertura(regras, produtos, canais) })
  })

  app.get('/api/precos', (c) => c.json(carregarPrecos(db)))

  app.post('/api/simular', async (c) => {
    const e = simulacao.parse(await c.req.json())
    const produto = carregarProdutos(db).find((p) => p.sku === e.sku)
    if (!produto) throw new ErroDeRegra('Produto não encontrado', 404)
    if (!carregarCanais(db).some((x) => x.id === e.canal)) throw new ErroDeRegra('Canal não encontrado', 404)
    const { parametros, origem } = resolverParametros(ordenar(carregarRegras(db)), produto, e.canal)
    const usados = { ...parametros, ...e.ajustes }
    if (!completo(usados)) throw new ErroDeRegra('Faltam parâmetros: nenhuma regra os define para este produto')
    const custo = e.custo ?? produto.custo
    const resultado = resolver(custo, usados)
    const preco = e.preco ?? resultado.preco
    return c.json({ parametros: usados, origem, resultado, composicao: preco === null ? null : compor(custo, usados, preco) })
  })

  app.post('/api/impacto', async (c) => {
    const { regras: _, ...r } = avaliar(mudanca.parse(await c.req.json()))
    return c.json(r)
  })

  app.post('/api/versoes', async (c) => {
    const e = publicacao.parse(await c.req.json())
    const id = db.tx(() => {
      if (e.versaoBase !== versaoAtual(db)) throw new ErroDeRegra('As regras mudaram desde que você abriu. Recarregue e confira de novo', 409)
      const r = avaliar(e.mudanca)
      if (!r.mudancas.length) throw new ErroDeRegra('Nada mudou nas regras', 409)
      if (r.resumo.perdemPreco && !e.aceitarSemPreco) throw new ErroDeRegra(`${r.resumo.perdemPreco} preço(s) ficariam sem solução`)
      const voltaA = e.mudanca.tipo === 'voltar' ? e.mudanca.versao : undefined
      return publicar(db, { regras: r.regras, autor: e.autor, motivo: e.motivo, tipo: voltaA ? 'volta' : 'regra', agora: agora(), voltaA })
    })
    return c.json({ id }, 201)
  })

  app.get('/api/versoes', (c) => c.json(db.all<Versao & { mudaram: number }>(`
    SELECT v.*, (
      SELECT COUNT(*) FROM preco d LEFT JOIN preco a ON a.versao_id = v.id - 1 AND a.sku = d.sku AND a.canal_id = d.canal_id
      WHERE d.versao_id = v.id AND a.preco IS NOT d.preco
    ) AS mudaram FROM versao v ORDER BY v.id DESC`)))

  app.get('/api/versoes/:id', (c) => {
    const versao = acharVersao(Number(c.req.param('id')))
    const antes = versao.id - 1
    return c.json({
      versao, atual: versaoAtual(db),
      mudancas: compararRegras(carregarRegras(db, antes), carregarRegras(db, versao.id)),
      ...compararPrecos(carregarPrecos(db, antes), carregarPrecos(db, versao.id)),
    })
  })

  // Custo novo muda preço, então também vira versão: o histórico explica qualquer mudança de preço.
  const registrar = (autor: string, motivo: string) => publicar(db, { regras: carregarRegras(db), autor, motivo, tipo: 'catalogo', agora: agora() })
  const exigirCategoria = (nome: string) => { if (!categorias().includes(nome)) throw new ErroDeRegra('Categoria não existe') }

  app.post('/api/produtos', async (c) => {
    const p = produtoNovo.parse(await c.req.json())
    exigirCategoria(p.categoria)
    const versao = db.tx(() => {
      if (db.get('SELECT 1 FROM produto WHERE sku = ?', p.sku)) throw new ErroDeRegra('Já existe produto com este SKU', 409)
      db.run('INSERT INTO produto (sku, nome, categoria, custo) VALUES (?, ?, ?, ?)', p.sku, p.nome, p.categoria, p.custo)
      return registrar(p.autor, `Produto novo: ${p.sku}`)
    })
    return c.json({ versao }, 201)
  })

  app.put('/api/produtos/:sku', async (c) => {
    const sku = c.req.param('sku')
    const p = produtoEditado.parse(await c.req.json())
    exigirCategoria(p.categoria)
    const versao = db.tx(() => {
      const antes = db.get<{ custo: number; categoria: string }>('SELECT custo, categoria FROM produto WHERE sku = ?', sku)
      if (!antes) throw new ErroDeRegra('Produto não encontrado', 404)
      db.run('UPDATE produto SET nome = ?, categoria = ?, custo = ? WHERE sku = ?', p.nome, p.categoria, p.custo, sku)
      if (antes.custo === p.custo && antes.categoria === p.categoria) return versaoAtual(db)
      const oque = [antes.custo !== p.custo && 'Custo', antes.categoria !== p.categoria && 'Categoria'].filter(Boolean).join(' e ')
      return registrar(p.autor, `${oque} de ${sku}`)
    })
    return c.json({ versao })
  })

  return app
}
