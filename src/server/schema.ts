import type { Canal, Faixa, Produto, Regra } from '../core/tipos.ts'
import type { Db } from './db.ts'
import { carregarRegras, publicar } from './repositorio.ts'

export function criarTabelas(db: Db) {
  db.exec(`
  CREATE TABLE IF NOT EXISTS canal (id TEXT PRIMARY KEY, nome TEXT NOT NULL UNIQUE, ordem INTEGER NOT NULL);
  CREATE TABLE IF NOT EXISTS categoria (nome TEXT PRIMARY KEY);
  CREATE TABLE IF NOT EXISTS produto (
    sku TEXT PRIMARY KEY, nome TEXT NOT NULL,
    categoria TEXT NOT NULL REFERENCES categoria(nome),
    custo INTEGER NOT NULL CHECK (custo > 0)
  );
  CREATE TABLE IF NOT EXISTS versao (
    id INTEGER PRIMARY KEY, criada_em TEXT NOT NULL, autor TEXT NOT NULL, motivo TEXT NOT NULL,
    tipo TEXT NOT NULL CHECK (tipo IN ('regra', 'volta', 'catalogo')),
    volta_a INTEGER REFERENCES versao(id),
    CHECK ((tipo = 'volta') = (volta_a IS NOT NULL))
  );
  CREATE TABLE IF NOT EXISTS regra (
    versao_id INTEGER NOT NULL REFERENCES versao(id), id INTEGER NOT NULL,
    nome TEXT NOT NULL, prioridade INTEGER NOT NULL, ativa INTEGER NOT NULL CHECK (ativa IN (0, 1)),
    canal_id TEXT REFERENCES canal(id), categoria TEXT REFERENCES categoria(nome), sku TEXT REFERENCES produto(sku),
    margem INTEGER CHECK (margem BETWEEN 0 AND 9000), imposto INTEGER CHECK (imposto BETWEEN 0 AND 9000),
    comissao TEXT CHECK (comissao IS NULL OR json_valid(comissao)),
    frete_valor INTEGER CHECK (frete_valor >= 0), frete_a_partir INTEGER CHECK (frete_a_partir >= 0),
    final TEXT CHECK (final IN ('centavo', '00', '90', '99', '9,90')),
    PRIMARY KEY (versao_id, id),
    CHECK (sku IS NULL OR categoria IS NULL),
    CHECK ((frete_valor IS NULL) = (frete_a_partir IS NULL))
  );
  CREATE TABLE IF NOT EXISTS preco (
    versao_id INTEGER NOT NULL REFERENCES versao(id), sku TEXT NOT NULL REFERENCES produto(sku),
    canal_id TEXT NOT NULL REFERENCES canal(id), custo INTEGER NOT NULL,
    preco INTEGER CHECK (preco > 0), lucro INTEGER, margem INTEGER,
    situacao TEXT NOT NULL CHECK (situacao IN ('exata', 'folga', 'sem_solucao', 'incompleta')),
    PRIMARY KEY (versao_id, sku, canal_id),
    CHECK ((preco IS NULL) = (situacao IN ('sem_solucao', 'incompleta')))
  );
  CREATE INDEX IF NOT EXISTS produto_categoria ON produto(categoria);
  `)
}

const CANAIS: Canal[] = [
  { id: 'loja', nome: 'Loja própria' }, { id: 'mercadao', nome: 'Mercadão' },
  { id: 'vitrine', nome: 'Vitrine' }, { id: 'praca', nome: 'Praça Nova' },
]
const PRODUTOS: [categoria: string, sku: string, nome: string, custo: number][] = [
  ['Furação', 'FUR-013', 'Jogo de brocas, 13 peças', 3980],
  ['Furação', 'FUR-101', 'Furadeira de impacto 650 W', 14890],
  ['Furação', 'FUR-118', 'Parafusadeira 12 V', 18750],
  ['Furação', 'FUR-020', 'Broca chata, 6 peças', 2440],
  ['Furação', 'FUR-031', 'Serra copo bimetal 51 mm', 3190],
  ['Furação', 'FUR-044', 'Mandril de aperto rápido', 4670],
  ['Corte', 'COR-010', 'Estilete profissional 18 mm', 1180],
  ['Corte', 'COR-022', 'Serrote de poda 12”', 2760],
  ['Corte', 'COR-035', 'Alicate de corte 7”', 3420],
  ['Corte', 'COR-050', 'Tesoura de aviação', 4390],
  ['Corte', 'COR-104', 'Serra tico-tico 500 W', 16940],
  ['Corte', 'COR-120', 'Esmerilhadeira 4 1/2”', 15680],
  ['Medição', 'MED-005', 'Trena 5 m', 1460],
  ['Medição', 'MED-008', 'Trena 8 m emborrachada', 2590],
  ['Medição', 'MED-017', 'Paquímetro digital 150 mm', 5240],
  ['Medição', 'MED-024', 'Nível de alumínio 60 cm', 3370],
  ['Medição', 'MED-040', 'Medidor a laser 40 m', 11200],
  ['Medição', 'MED-061', 'Esquadro combinado 12”', 2980],
  ['Fixação', 'FIX-002', 'Bucha 8 mm, 100 unidades', 890],
  ['Fixação', 'FIX-011', 'Parafusos sortidos, 300 peças', 1970],
  ['Fixação', 'FIX-026', 'Chaves combinadas, 8 peças', 6150],
  ['Fixação', 'FIX-033', 'Jogo de soquetes, 40 peças', 9480],
  ['Fixação', 'FIX-047', 'Grampo tipo C 4”', 2230],
  ['Proteção', 'PRO-001', 'Óculos de proteção', 640],
  ['Proteção', 'PRO-009', 'Luva nitrílica, 3 pares', 1320],
  ['Proteção', 'PRO-014', 'Protetor auricular concha', 2850],
  ['Proteção', 'PRO-022', 'Máscara PFF2, 10 unidades', 2110],
  ['Proteção', 'PRO-030', 'Bota de segurança', 7890],
]
const DIA = 86_400_000

/** Dados fictícios. Só entra com o banco vazio. O histórico nasce pelo mesmo caminho das publicações reais. */
export function semear(db: Db, agora = new Date()) {
  if (db.get('SELECT 1 FROM canal LIMIT 1')) return
  const faixa = (abaixoDe: number | null, bps: number, tarifa = 0): Faixa => ({ abaixoDe, bps, tarifa })
  const regra = (id: number, nome: string, prioridade: number, resto: Partial<Regra>): Regra =>
    ({ id, nome, prioridade, ativa: true, canal: null, categoria: null, sku: null, parametros: {}, ...resto })
  const inicial = [
    regra(1, 'Geral da empresa', 0, { parametros: { margem: 1800, imposto: 800, frete: { valor: 0, aPartirDe: 0 }, final: '90' } }),
    regra(2, 'Taxas da loja própria', 0, { canal: 'loja', parametros: { comissao: [faixa(null, 399, 40)], frete: { valor: 1500, aPartirDe: 19900 } } }),
    regra(3, 'Taxas do Mercadão', 0, { canal: 'mercadao', parametros: { comissao: [faixa(7900, 1400, 650), faixa(null, 1400)], frete: { valor: 2190, aPartirDe: 7900 } } }),
    regra(4, 'Taxas da Vitrine', 0, { canal: 'vitrine', parametros: { comissao: [faixa(10000, 1800, 400), faixa(null, 1400, 1600)] } }),
    regra(5, 'Taxas da Praça Nova', 0, { canal: 'praca', parametros: { comissao: [faixa(5000, 1800, 300), faixa(null, 1200)] } }),
  ]
  const produto = (p: (typeof PRODUTOS)[number]): Produto => ({ categoria: p[0], sku: p[1], nome: p[2], custo: p[3] })
  db.tx(() => {
    CANAIS.forEach((c, i) => db.run('INSERT INTO canal VALUES (?, ?, ?)', c.id, c.nome, i))
    for (const c of new Set(PRODUTOS.map((p) => p[0]))) db.run('INSERT INTO categoria VALUES (?)', c)
    for (const p of PRODUTOS.map(produto)) {
      const custo = p.sku === 'FUR-118' ? 17600 : p.custo
      db.run('INSERT INTO produto VALUES (?, ?, ?, ?)', p.sku, p.nome, p.categoria, custo)
    }
    const passo = (dias: number, autor: string, motivo: string, muda: (r: Regra[]) => Regra[], tipo: 'regra' | 'catalogo' = 'regra') => {
      publicar(db, { regras: muda(carregarRegras(db)), autor, motivo, tipo, agora: new Date(agora.getTime() - dias * DIA - ((dias * 47) % 400) * 60_000) })
    }
    const mais = (r: Regra) => (rs: Regra[]) => [...rs, r]
    passo(62, 'Helena Prado', 'Cadastro das regras de base', () => inicial)
    passo(48, 'Helena Prado', 'Medição vende bem com margem maior', mais(regra(6, 'Medição', 10, { categoria: 'Medição', parametros: { margem: 2400 } })))
    passo(35, 'Davi Sales', 'Vitrine criou faixa intermediária', (rs) => rs.map((r) => r.id === 4
      ? { ...r, parametros: { comissao: [faixa(8000, 2000, 400), faixa(20000, 1400, 1600), faixa(null, 1400, 2600)] } } : r))
    passo(27, 'Helena Prado', 'Proteção puxa a compra no Mercadão', mais(regra(7, 'Proteção no Mercadão', 20, { canal: 'mercadao', categoria: 'Proteção', parametros: { margem: 1200, final: '99' } })))
    db.run('UPDATE produto SET custo = ? WHERE sku = ?', 18750, 'FUR-118')
    passo(16, 'Davi Sales', 'Custo de FUR-118: novo lote', (rs) => rs, 'catalogo')
    passo(9, 'Davi Sales', 'Aproximar da concorrência na Vitrine', mais(regra(8, 'Medição na Vitrine', 5, { canal: 'vitrine', categoria: 'Medição', parametros: { margem: 2000 } })))
    passo(3, 'Helena Prado', 'Furadeira em destaque até o fim do mês', (rs) => [
      ...rs,
      regra(9, 'Furadeira em destaque', 30, { sku: 'FUR-101', parametros: { margem: 1100, final: '9,90' } }),
      regra(10, 'Queima de corte', 40, { categoria: 'Corte', ativa: false, parametros: { margem: 500 } }),
    ])
  })
}
