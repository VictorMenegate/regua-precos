import { useState } from 'react'
import type { PrecoCalculado } from '../../core/impacto.ts'
import type { Produto } from '../../core/tipos.ts'
import { Dinheiro } from '../campos.tsx'
import { guardarAutor, lerAutor } from '../Impacto.tsx'
import { api, useDados } from '../kit/api.ts'
import { dinheiro, pct } from '../kit/formato.ts'
import { Botao, Campo, Cartao, Dialogo, Estado, Tabela, tentar, Topo, type Coluna } from '../kit/ui.tsx'
import type { EstadoApp, PropsTela } from '../tipos.ts'

const semAcento = (t: string) => t.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()

export function Catalogo({ estado, recarregar }: PropsTela) {
  const precos = useDados<PrecoCalculado[]>('/api/precos')
  const [texto, setTexto] = useState('')
  const [categoria, setCategoria] = useState('')
  const [edita, setEdita] = useState<Produto | 'novo' | null>(null)
  const mapa = new Map(precos.dados?.map((p) => [`${p.sku}|${p.canal}`, p]))
  const busca = semAcento(texto.trim())
  const linhas = estado.produtos.filter((p) => (!categoria || p.categoria === categoria) && semAcento(`${p.sku} ${p.nome}`).includes(busca))
  const colunas: Coluna<Produto>[] = [
    { titulo: 'Produto', ver: (p) => <>{p.nome}<small>{p.sku} · {p.categoria}</small></> },
    { titulo: 'Custo', num: true, ver: (p) => dinheiro(p.custo) },
    ...estado.canais.map((c): Coluna<Produto> => ({ titulo: c.nome, num: true, ver: (p) => {
      const x = mapa.get(`${p.sku}|${c.id}`)
      return x && (
        <a className="celula" href={`#/?sku=${encodeURIComponent(p.sku)}&canal=${c.id}`}>
          {x.preco === null ? <span className="tom-ruim">Sem preço</span> : dinheiro(x.preco)}
          {x.margem !== null && <small>{pct(x.margem / 10000)}</small>}
        </a>)
    } })),
  ]
  return (
    <>
      <Topo titulo="Catálogo" sub={`Preços da versão ${estado.versao}`}>
        <Botao disabled={!precos.dados} onClick={() => baixar(estado, linhas, mapa)}>Baixar CSV</Botao>
        <Botao tipo="primario" onClick={() => setEdita('novo')}>Novo produto</Botao>
      </Topo>
      <div className="linha-flex filtros">
        <input type="search" aria-label="Buscar" placeholder="Nome ou SKU" value={texto} onChange={(e) => setTexto(e.target.value)} />
        <select aria-label="Categoria" value={categoria} onChange={(e) => setCategoria(e.target.value)}><option value="">Todas as categorias</option>{estado.categorias.map((c) => <option key={c}>{c}</option>)}</select>
      </div>
      <Cartao><Estado {...precos}><Tabela linhas={linhas} colunas={colunas} chave={(p) => p.sku} aoAbrir={setEdita} vazio="Nenhum produto encontrado" /></Estado></Cartao>
      {edita && <EditorProduto estado={estado} produto={edita === 'novo' ? null : edita} aoFechar={() => setEdita(null)}
        aoSalvar={async () => { setEdita(null); await Promise.all([recarregar(), precos.recarregar()]) }} />}
    </>
  )
}

function EditorProduto(p: { estado: EstadoApp; produto: Produto | null; aoFechar: () => void; aoSalvar: () => Promise<void> }) {
  const [v, setV] = useState<Produto>(p.produto ?? { sku: '', nome: '', categoria: p.estado.categorias[0] ?? '', custo: NaN })
  const [autor, setAutor] = useState(lerAutor)
  const pronto = v.sku.trim().length >= 3 && v.nome.trim().length >= 2 && v.custo > 0 && autor.trim().length >= 2
  const salvar = () => tentar(async () => {
    const { sku, ...resto } = v
    if (p.produto) await api(`/api/produtos/${encodeURIComponent(sku)}`, 'PUT', { ...resto, autor })
    else await api('/api/produtos', 'POST', { ...v, autor })
    guardarAutor(autor)
    await p.aoSalvar()
  }, 'Produto salvo')
  return (
    <Dialogo titulo={p.produto?.sku ?? 'Novo produto'} aoFechar={p.aoFechar} pe={<><Botao onClick={p.aoFechar}>Cancelar</Botao><Botao tipo="primario" disabled={!pronto} onClick={salvar}>Salvar</Botao></>}>
      {!p.produto && <Campo rotulo="SKU">{(id) => <input id={id} value={v.sku} maxLength={20} onChange={(e) => setV({ ...v, sku: e.target.value.toUpperCase() })} />}</Campo>}
      <Campo rotulo="Nome">{(id) => <input id={id} value={v.nome} maxLength={80} onChange={(e) => setV({ ...v, nome: e.target.value })} />}</Campo>
      <div className="dupla">
        <Campo rotulo="Categoria">{(id) => <select id={id} value={v.categoria} onChange={(e) => setV({ ...v, categoria: e.target.value })}>{p.estado.categorias.map((c) => <option key={c}>{c}</option>)}</select>}</Campo>
        <Campo rotulo="Custo">{(id) => <Dinheiro id={id} valor={v.custo} aoMudar={(custo) => setV({ ...v, custo })} />}</Campo>
      </div>
      <Campo rotulo="Quem">{(id) => <input id={id} value={autor} maxLength={60} onChange={(e) => setAutor(e.target.value)} />}</Campo>
    </Dialogo>
  )
}

function baixar(estado: EstadoApp, linhas: Produto[], mapa: Map<string, PrecoCalculado>) {
  const reais = (c: number | null | undefined) => (c == null ? '' : (c / 100).toFixed(2).replace('.', ','))
  // Planilha executa célula que começa com = + - @; o apóstrofo a mantém como texto.
  const celula = (t: string) => `"${(/^[=+\-@]/.test(t) ? `'${t}` : t).replaceAll('"', '""')}"`
  const csv = [
    ['SKU', 'Produto', 'Categoria', 'Custo', ...estado.canais.map((c) => c.nome)].map(celula).join(';'),
    ...linhas.map((p) => [celula(p.sku), celula(p.nome), celula(p.categoria), reais(p.custo), ...estado.canais.map((c) => reais(mapa.get(`${p.sku}|${c.id}`)?.preco))].join(';')),
  ].join('\r\n')
  const url = URL.createObjectURL(new Blob(['\ufeff', csv], { type: 'text/csv;charset=utf-8' }))
  Object.assign(document.createElement('a'), { href: url, download: `precos-v${estado.versao}.csv` }).click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
