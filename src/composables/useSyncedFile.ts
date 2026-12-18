import { getCurrentScope, onScopeDispose, ref, type Ref } from 'vue'
import { plainCopy } from '../domain/plainCopy'
import { ConflictError, type Versioned } from '../storage/DataStore'

export const MAX_CONFLICT_RETRIES = 3

export function toError(e: unknown): Error {
  return e instanceof Error ? e : new Error(String(e))
}

export interface SyncedFileOptions<T, Op> {
  /** aktueller Stand in der Oberfläche; null = noch nicht geladen */
  read(): T | null
  write(data: T): void
  load(): Promise<Versioned<T | null>>
  save(data: T, etag: string | null): Promise<string>
  /** Wendet eine Operation rein an (Eingabe bleibt unverändert). */
  apply(data: T, op: Op): T
  /** Stand, auf den eigene Änderungen nach einem Konflikt angewendet werden, wenn die Datei leer ist. */
  empty(): T
  canWrite(): boolean
  delayMs: number
}

export interface SyncedFile<Op> {
  saving: Ref<boolean>
  error: Ref<Error | null>
  /** Nach dem Laden: Stand `etag` gilt, keine eigenen Änderungen offen. */
  reset(etag: string | null): void
  /** Ändert den Stand sofort und speichert verzögert. */
  push(op: Op): void
  flush(): Promise<void>
  /** Lädt neu, falls die Datei woanders geändert wurde; eigene offene Änderungen bleiben. */
  refresh(): Promise<void>
  /** Meldung „Datei geändert“ (Live-Updates): lädt nach, wenn sie nicht vom eigenen Speichern stammt. */
  notify(change: { etag: string | null }): void
  /** Läuft nach laufenden Speicherungen, damit kein halber Stand überschrieben wird. */
  enqueue(task: () => Promise<void>): Promise<void>
}

/**
 * Hält eine Datei mit dem Server synchron: Änderungen sind kleine, wiederholbare Operationen,
 * die verzögert gespeichert werden. Bei einem Speicherkonflikt lädt es neu, wendet die eigenen
 * Operationen auf den frischen Stand an und speichert erneut (F-38, docs/architektur.md 6.2).
 */
export function useSyncedFile<T, Op>(options: SyncedFileOptions<T, Op>): SyncedFile<Op> {
  const saving = ref(false)
  const error = ref<Error | null>(null)

  let etag: string | null = null
  let pending: Op[] = []
  let timer: ReturnType<typeof setTimeout> | undefined
  let chain: Promise<void> = Promise.resolve()

  function clearTimer() {
    if (timer !== undefined) {
      clearTimeout(timer)
      timer = undefined
    }
  }

  function enqueue(task: () => Promise<void>): Promise<void> {
    const run = chain.then(task)
    chain = run
    return run
  }

  function replay(base: T, ops: Op[]): T {
    let next = base
    for (const op of ops) next = options.apply(next, op)
    return next
  }

  async function doRefresh() {
    try {
      const fresh = await options.load()
      if (fresh.etag === etag || !fresh.data) return
      options.write(replay(fresh.data, pending))
      etag = fresh.etag
    } catch (e) {
      error.value = toError(e)
    }
  }

  async function doSave() {
    const current = options.read()
    if (pending.length === 0 || current === null) return
    let ops = pending
    pending = []
    saving.value = true
    try {
      let snapshot = plainCopy(current)
      for (let attempt = 0; ; attempt++) {
        try {
          etag = await options.save(snapshot, etag)
          error.value = null
          return
        } catch (e) {
          if (!(e instanceof ConflictError) || attempt >= MAX_CONFLICT_RETRIES) throw e
          const fresh = await options.load()
          ops = [...ops, ...pending]
          pending = []
          const next = replay(fresh.data ?? options.empty(), ops)
          etag = fresh.etag
          options.write(next)
          snapshot = plainCopy(next)
        }
      }
    } catch (e) {
      error.value = toError(e)
      pending = [...ops, ...pending]
    } finally {
      saving.value = false
    }
  }

  function flush(): Promise<void> {
    clearTimer()
    return enqueue(doSave)
  }

  function push(op: Op) {
    const current = options.read()
    if (!options.canWrite() || current === null) return
    options.write(options.apply(current, op))
    pending.push(op)
    clearTimer()
    timer = setTimeout(() => void flush(), options.delayMs)
  }

  if (getCurrentScope()) {
    onScopeDispose(() => {
      if (pending.length > 0) void flush()
      clearTimer()
    })
  }

  return {
    saving,
    error,
    reset(loadedEtag) {
      clearTimer()
      etag = loadedEtag
      pending = []
    },
    push,
    flush,
    refresh: () => enqueue(doRefresh),
    notify(change) {
      if (change.etag === null || change.etag !== etag) void enqueue(doRefresh)
    },
    enqueue
  }
}
