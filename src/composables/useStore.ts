import { inject, provide, type InjectionKey } from 'vue'
import { createDocument, type OpenedFile } from '../storage/createDocument'
import type { DataStore, PacklistDocument } from '../storage/DataStore'
import { createStore } from '../storage/createStore'

export const storeKey: InjectionKey<DataStore> = Symbol('zeltkonfigurator-store')

export function provideStore(store: DataStore): void {
  provide(storeKey, store)
}

/**
 * Liefert den bereitgestellten Store (Tests, Vorschau), sonst den echten (createStore). Jede
 * Ansicht bekommt ihren eigenen; muss in setup() aufgerufen werden.
 */
export function useStore(): DataStore {
  return inject(storeKey, null) ?? createStore()
}

/** Liefert die gerade geöffnete Packlisten-Datei; wird in setup() aufgerufen. */
export type DocumentFactory = () => PacklistDocument

export const documentKey: InjectionKey<DocumentFactory> = Symbol('zeltkonfigurator-document')

/** Die geöffnete Packlisten-Datei: die bereitgestellte (Tests, Vorschau), sonst die aus OpenCloud. */
export function usePacklistDocument(opened: OpenedFile): PacklistDocument {
  const factory = inject(documentKey, null)
  return factory ? factory() : createDocument(opened)
}
