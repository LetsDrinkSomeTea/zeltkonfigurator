import { computed, getCurrentScope, onScopeDispose, ref, type ComputedRef, type Ref } from 'vue'
import { defaultCatalogData, resolveCatalog } from '../domain/catalog'
import { applyFileOp, toStock, type StockEntries, type StockOp } from '../domain/stockOps'
import type { Catalog, CatalogData, Stock, StockFile } from '../domain/types'
import { onVisible } from './onVisible'
import { useStore } from './useStore'
import { toError, useSyncedFile } from './useSyncedFile'

export const STOCK_SAVE_DELAY_MS = 800

export interface UseStock {
  entries: ComputedRef<StockEntries>
  stock: ComputedRef<Stock>
  /** Katalog-Daten der Materialliste (mitgelieferte, solange keine eigenen gespeichert sind) */
  catalogData: ComputedRef<CatalogData>
  /** aufgelöster Katalog zum Rechnen und Anzeigen */
  catalog: ComputedRef<Catalog>
  loading: Ref<boolean>
  saving: Ref<boolean>
  error: Ref<Error | null>
  canWrite: Ref<boolean>
  load(): Promise<void>
  /** Lädt still nach, wenn die Datei woanders geändert wurde; eigene ungespeicherte Änderungen bleiben. */
  refresh(): Promise<void>
  setQuantity(articleId: string, quantity: number): void
  setNote(articleId: string, note: string): void
  removeEntry(articleId: string): void
  /** Katalog bearbeiten (Kategorien, Artikel, Dächer, Zelttypen) */
  edit(op: StockOp): void
  flush(): Promise<void>
}

const emptyStockFile = (): StockFile => ({ schemaVersion: 1, stock: {} })

export function useStock(): UseStock {
  const store = useStore()
  const file = ref<StockFile>(emptyStockFile())
  const entries = computed(() => file.value.stock)
  const catalogData = computed(() => file.value.catalog ?? defaultCatalogData)
  const catalog = computed(() => resolveCatalog(catalogData.value))
  const loading = ref(false)
  const canWrite = ref(false)
  const stock = computed(() => toStock(entries.value))

  const sync = useSyncedFile<StockFile, StockOp>({
    read: () => file.value,
    write: (data) => (file.value = data),
    load: () => store.loadStock(),
    save: (data, etag) => store.saveStock(data, etag),
    apply: applyFileOp,
    empty: emptyStockFile,
    canWrite: () => canWrite.value,
    delayMs: STOCK_SAVE_DELAY_MS
  })
  const { error } = sync

  let unwatch: (() => void)[] | undefined

  async function load() {
    loading.value = true
    error.value = null
    try {
      const [writable, loaded] = await Promise.all([store.canWrite(), store.loadStock()])
      canWrite.value = writable
      file.value = loaded.data
      sync.reset(loaded.etag)
      watchChanges()
    } catch (e) {
      error.value = toError(e)
    } finally {
      loading.value = false
    }
  }

  function watchChanges() {
    if (unwatch) return
    const changed = store.watchStock?.(sync.notify)
    unwatch = [onVisible(() => void sync.refresh())]
    if (changed) unwatch.push(changed)
  }

  if (getCurrentScope()) {
    onScopeDispose(() => {
      for (const stop of unwatch ?? []) stop()
    })
  }

  return {
    entries,
    stock,
    catalogData,
    catalog,
    loading,
    saving: sync.saving,
    error,
    canWrite,
    load,
    refresh: sync.refresh,
    setQuantity: (articleId, quantity) => sync.push({ type: 'setQuantity', articleId, quantity }),
    setNote: (articleId, note) => sync.push({ type: 'setNote', articleId, note }),
    removeEntry: (articleId) => sync.push({ type: 'remove', articleId }),
    edit: sync.push,
    flush: sync.flush
  }
}
