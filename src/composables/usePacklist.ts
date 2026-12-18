import {
  computed,
  getCurrentScope,
  onScopeDispose,
  ref,
  shallowRef,
  type ComputedRef,
  type Ref
} from 'vue'
import { catalog as defaultCatalog, catalogOf } from '../domain/catalog'
import {
  createPacklist,
  createTentConfig,
  defaultTentOptions,
  fingerprint
} from '../domain/packlist'
import { applyOp, newId, type PacklistOp } from '../domain/packlistOps'
import { toStock } from '../domain/stockOps'
import type { Catalog, Finish, PacklistFile, Part, Stock, TentConfig } from '../domain/types'
import type { PacklistDocument } from '../storage/DataStore'
import { onVisible } from './onVisible'
import { useStore } from './useStore'
import { toError, useSyncedFile } from './useSyncedFile'

export const PACKLIST_SAVE_DELAY_MS = 800

export interface UsePacklist {
  list: Ref<PacklistFile | null>
  loading: Ref<boolean>
  saving: Ref<boolean>
  error: Ref<Error | null>
  canWrite: Ref<boolean>
  /** Katalog aus der Materialliste (Zelttypen, Artikel, Kategorien) */
  catalog: Ref<Catalog>
  /** Bestand oder Katalog haben sich seit der Berechnung geändert (F-37). */
  stale: ComputedRef<boolean>
  load(): Promise<void>
  /** Lädt still nach, wenn Packliste oder Bestand woanders geändert wurden. */
  refresh(): Promise<void>
  flush(): Promise<void>
  setDate(date: string | undefined): void
  setFinishOrder(order: Finish[]): void
  /** Fügt `count` Zelte in Standardkonfiguration hinzu und liefert deren IDs. */
  addTent(typeId: string, count?: number): string[]
  updateTent(tentId: string, patch: Partial<Omit<TentConfig, 'id' | 'typeId'>>): void
  /** Setzt Dach, Wand, Bauart und Ausführung auf die Standardkonfiguration des Zelttyps. */
  resetTent(tentId: string): void
  removeTent(tentId: string): void
  duplicateTent(tentId: string): void
  moveTent(tentId: string, direction: -1 | 1): void
  /** Verschiebt das Zelt an die (0-basierte) Position `index`, z. B. nach dem Ziehen. */
  moveTentTo(tentId: string, index: number): void
  toggleItem(articleId: string): void
  toggleExtra(extraId: string): void
  /** weiteres Material aus der Materialliste (ersetzt die Liste) */
  setMaterials(materials: Part[]): void
  addExtra(text: string, quantity: number): void
  removeExtra(extraId: string): void
  recalc(): void
}

/**
 * Bearbeitet die Packliste in `doc`. Der Bestand kommt immer vom festen Ablageort (useStore).
 */
export function usePacklist(doc: PacklistDocument): UsePacklist {
  const store = useStore()
  const list = ref<PacklistFile | null>(null)
  const loading = ref(false)
  const canWrite = ref(false)
  const stock = ref<Stock>({})
  const catalog = shallowRef<Catalog>(defaultCatalog)
  const stockLoaded = ref(false)

  const stale = computed(
    () =>
      list.value !== null &&
      stockLoaded.value &&
      list.value.fingerprint !== fingerprint(catalog.value, stock.value)
  )

  const ctx = () => ({ catalog: catalog.value, stock: stock.value })
  const emptyList = () => createPacklist(doc.name, catalog.value, stock.value)

  const sync = useSyncedFile<PacklistFile, PacklistOp>({
    read: () => list.value,
    write: (data) => (list.value = data),
    load: () => doc.load(),
    save: (data, etag) => doc.save(data, etag),
    apply: (data, op) => applyOp(data, op, ctx()),
    empty: emptyList,
    canWrite: () => canWrite.value,
    delayMs: PACKLIST_SAVE_DELAY_MS
  })
  const { error, push } = sync

  let stockEtag: string | null = null
  const unwatch: (() => void)[] = []

  async function load() {
    loading.value = true
    error.value = null
    try {
      const [writable, stockFile, loaded] = await Promise.all([
        doc.canWrite(),
        store.loadStock(),
        doc.load()
      ])
      canWrite.value = writable
      stock.value = toStock(stockFile.data.stock)
      catalog.value = catalogOf(stockFile.data)
      stockLoaded.value = true
      stockEtag = stockFile.etag
      let etag = loaded.etag
      if (loaded.data) {
        list.value = loaded.data
      } else {
        // Leere Datei, frisch über „Neu“ angelegt: mit einer leeren Packliste füllen.
        const created = emptyList()
        if (writable) {
          etag = await doc.save(created, etag)
        }
        list.value = created
      }
      sync.reset(etag)
      watchChanges()
    } catch (e) {
      list.value = null
      error.value = toError(e)
    } finally {
      loading.value = false
    }
  }

  function watchChanges() {
    if (unwatch.length > 0) return
    const listChanged = doc.watch?.(sync.notify)
    const stockChanged = store.watchStock?.((change) => {
      if (change.etag === null || change.etag !== stockEtag) void sync.enqueue(refreshStock)
    })
    unwatch.push(onVisible(() => void refresh()))
    for (const stop of [listChanged, stockChanged]) if (stop) unwatch.push(stop)
  }

  /** Neuer Bestand oder Katalog: Die Liste zeigt dann „Neu berechnen“ an (stale). */
  async function refreshStock() {
    try {
      const fresh = await store.loadStock()
      if (fresh.etag === stockEtag) return
      stock.value = toStock(fresh.data.stock)
      catalog.value = catalogOf(fresh.data)
      stockEtag = fresh.etag
    } catch (e) {
      error.value = toError(e)
    }
  }

  async function refresh() {
    await sync.enqueue(refreshStock)
    await sync.refresh()
  }

  function toggleItem(articleId: string) {
    const item = list.value?.items.find((i) => i.articleId === articleId)
    if (item) {
      push({ type: 'setItemChecked', articleId, checked: !item.checked })
    }
  }

  function toggleExtra(extraId: string) {
    const extra = list.value?.extraItems.find((e) => e.id === extraId)
    if (extra) {
      push({ type: 'setExtraChecked', extraId, checked: !extra.checked })
    }
  }

  function addTent(typeId: string, count = 1): string[] {
    const type = catalog.value.tentTypes.find((t) => t.id === typeId)
    if (!type) {
      return []
    }
    const ids: string[] = []
    for (let i = 0; i < count; i++) {
      const id = newId()
      ids.push(id)
      push({ type: 'addTent', tent: { ...createTentConfig(type), id } })
    }
    return ids
  }

  function resetTent(tentId: string) {
    const tent = list.value?.tents.find((t) => t.id === tentId)
    const type = catalog.value.tentTypes.find((t) => t.id === tent?.typeId)
    if (type) {
      push({ type: 'updateTent', tentId, patch: defaultTentOptions(type) })
    }
  }

  if (getCurrentScope()) {
    onScopeDispose(() => {
      for (const stop of unwatch.splice(0)) stop()
    })
  }

  return {
    list,
    catalog,
    loading,
    saving: sync.saving,
    error,
    canWrite,
    stale,
    load,
    refresh,
    flush: sync.flush,
    setDate: (date) => push({ type: 'setDate', date }),
    setFinishOrder: (order) => push({ type: 'setFinishOrder', order }),
    addTent,
    updateTent: (tentId, patch) => push({ type: 'updateTent', tentId, patch }),
    resetTent,
    removeTent: (tentId) => push({ type: 'removeTent', tentId }),
    duplicateTent: (tentId) => push({ type: 'duplicateTent', tentId, newId: newId() }),
    moveTent: (tentId, direction) => push({ type: 'moveTent', tentId, direction }),
    moveTentTo: (tentId, index) => push({ type: 'moveTentTo', tentId, index }),
    toggleItem,
    toggleExtra,
    setMaterials: (materials) => push({ type: 'setMaterials', materials }),
    addExtra: (text, quantity) =>
      push({
        type: 'addExtra',
        extra: { id: newId(), text, quantity, checked: false }
      }),
    removeExtra: (extraId) => push({ type: 'removeExtra', extraId }),
    recalc: () => push({ type: 'recalc' })
  }
}
