import { defaultCatalogData } from './catalog'
import { plainCopy } from './plainCopy'
import {
  WALL_CATEGORY,
  type Article,
  type CatalogData,
  type CategoryDef,
  type RoofModule,
  type Stock,
  type StockFile,
  type TentTypeData
} from './types'

/**
 * Kleine, wiederholbare Änderungen an der Materialliste (Bestand und Katalog); siehe
 * docs/architektur.md 6.2. Alle Funktionen sind rein.
 */
export type StockEntries = StockFile['stock']

export type StockOp =
  | { type: 'setQuantity'; articleId: string; quantity: number }
  | { type: 'setNote'; articleId: string; note: string }
  | { type: 'remove'; articleId: string }
  // Katalog: anlegen bzw. ersetzen (gleiche id) und löschen
  | { type: 'upsertCategory'; category: CategoryDef }
  | { type: 'removeCategory'; id: string }
  | { type: 'upsertArticle'; article: Article }
  | { type: 'removeArticle'; id: string }
  | { type: 'upsertModule'; module: RoofModule }
  | { type: 'removeModule'; id: string }
  | { type: 'upsertTentType'; tentType: TentTypeData }
  | { type: 'removeTentType'; id: string }

export function normalizeQuantity(quantity: number): number {
  return Number.isFinite(quantity) ? Math.max(0, Math.floor(quantity)) : 0
}

function upsert<T extends { id: string }>(list: T[], item: T): T[] {
  const i = list.findIndex((x) => x.id === item.id)
  return i < 0 ? [...list, item] : list.map((x, j) => (j === i ? item : x))
}

/** Rein: wendet eine Katalog-Operation auf die Katalog-Daten an. */
export function applyCatalogOp(data: CatalogData, op: StockOp): CatalogData {
  switch (op.type) {
    case 'upsertCategory':
      return { ...data, categories: upsert(data.categories, op.category) }
    case 'removeCategory':
      // Wandmaterial braucht seine Kategorie; belegte Kategorien bleiben.
      if (op.id === WALL_CATEGORY || data.articles.some((a) => a.category === op.id)) return data
      return { ...data, categories: data.categories.filter((c) => c.id !== op.id) }
    case 'upsertArticle':
      return { ...data, articles: upsert(data.articles, op.article) }
    case 'removeArticle':
      return { ...data, articles: data.articles.filter((a) => a.id !== op.id) }
    case 'upsertModule':
      return { ...data, modules: upsert(data.modules, op.module) }
    case 'removeModule':
      return { ...data, modules: data.modules.filter((m) => m.id !== op.id) }
    case 'upsertTentType':
      return { ...data, tentTypes: upsert(data.tentTypes, op.tentType) }
    case 'removeTentType':
      return { ...data, tentTypes: data.tentTypes.filter((t) => t.id !== op.id) }
    default:
      return data
  }
}

/** Rein: wendet eine Operation auf die ganze Datei an. Unbekannte Artikel bleiben erhalten. */
export function applyFileOp(file: StockFile, op: StockOp): StockFile {
  if (op.type === 'setQuantity' || op.type === 'setNote' || op.type === 'remove') {
    return { ...file, stock: applyStockOp(file.stock, op) }
  }
  const catalog = applyCatalogOp(file.catalog ?? plainCopy(defaultCatalogData), op)
  // Ein gelöschter Artikel verschwindet auch aus dem Bestand.
  const stock =
    op.type === 'removeArticle'
      ? applyStockOp(file.stock, { type: 'remove', articleId: op.id })
      : file.stock
  return { ...file, stock, catalog }
}

/** Rein: wendet eine Bestands-Operation an und gibt neue Einträge zurück. */
export function applyStockOp(entries: StockEntries, op: StockOp): StockEntries {
  if (op.type !== 'setQuantity' && op.type !== 'setNote' && op.type !== 'remove') {
    return entries
  }
  const next: StockEntries = { ...entries }
  if (op.type === 'remove') {
    delete next[op.articleId]
    return next
  }
  const current = next[op.articleId] ?? { quantity: 0 }
  if (op.type === 'setQuantity') {
    next[op.articleId] = { ...current, quantity: normalizeQuantity(op.quantity) }
  } else {
    const note = op.note.trim()
    next[op.articleId] = note === '' ? { quantity: current.quantity } : { ...current, note }
  }
  return next
}

export function toStock(entries: StockEntries): Stock {
  return Object.fromEntries(Object.entries(entries).map(([id, e]) => [id, e.quantity]))
}
