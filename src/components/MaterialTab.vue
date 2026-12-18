<template>
  <div>
    <div class="zk-toolbar ext:mb-4">
      <oc-text-input
        id="zk-inventory-search"
        v-model="query"
        class="zk-search"
        :label="$gettext('Material suchen')"
        :default-value="$gettext('Name oder Kategorie')"
        :clear-button-enabled="true"
        :clear-button-accessible-label="$gettext('Suche zurücksetzen')"
      />
      <oc-switch
        v-model:checked="onlyAvailable"
        class="zk-filter"
        :label="$gettext('Nur vorhandene')"
      />
      <oc-button
        v-if="canWrite"
        appearance="filled"
        color-role="primary"
        :aria-expanded="adding"
        @click="startAdd"
      >
        <oc-icon name="add" size="small" />
        <span>{{ $gettext('Material hinzufügen') }}</span>
      </oc-button>
    </div>

    <ArticleForm
      v-if="adding"
      class="ext:mb-6"
      :title="$gettext('Neues Material')"
      :categories="catalog.categories"
      :with-quantity="true"
      @save="onAdd"
      @cancel="adding = false"
    />

    <p v-if="noMatches" class="zk-stock-hint" role="status">{{ $gettext('keine Treffer') }}</p>

    <section
      v-for="group in groups"
      :key="group.category"
      class="ext:mb-6"
      :aria-labelledby="`zk-group-${group.category}`"
    >
      <h2 :id="`zk-group-${group.category}`" class="ext:text-lg ext:font-bold ext:mb-2">
        {{ group.title }}
        <span class="zk-stock-hint">({{ group.articles.length }})</span>
      </h2>
      <ul class="zk-stock-list">
        <li v-for="article in group.articles" :key="article.id" class="zk-stock-row">
          <ArticleForm
            v-if="editing === article.id"
            class="zk-grow"
            :title="$gettext('%{name} bearbeiten', { name: article.name })"
            :categories="catalog.categories"
            :article="article"
            @save="(a) => onEdit(article.id, a)"
            @cancel="editing = null"
          />
          <div v-else class="zk-stock-name">
            <span>{{ article.name }}</span>
            <span v-if="canWrite && !article.wall" class="zk-article-actions">
              <oc-button
                appearance="raw"
                size="small"
                :aria-label="$gettext('%{name} bearbeiten', { name: article.name })"
                @click="editing = article.id"
              >
                <oc-icon name="pencil" size="small" />
              </oc-button>
              <oc-button
                appearance="raw"
                size="small"
                :aria-label="$gettext('%{name} löschen', { name: article.name })"
                @click="askDelete(article)"
              >
                <oc-icon name="delete-bin" size="small" />
              </oc-button>
            </span>
          </div>
          <StockEntryEditor
            v-if="canWrite && editing !== article.id"
            :article-id="article.id"
            :name="article.name"
            :quantity="quantityOf(article.id)"
            :note="noteOf(article.id)"
            @quantity="(n) => setQuantity(article.id, n)"
            @note="(note) => setNote(article.id, note)"
          />
          <template v-else-if="editing !== article.id">
            <span class="zk-stock-qty">{{ quantityOf(article.id) }}</span>
            <span class="zk-stock-note">{{ noteOf(article.id) }}</span>
          </template>
        </li>
      </ul>
    </section>

    <UnknownEntries
      v-if="unknown.length > 0"
      :entries="unknown"
      :can-write="canWrite"
      @remove="removeEntry"
    />

    <CategoryManager
      v-if="canWrite"
      :categories="catalog.categories"
      :articles="catalog.articles"
      @save="(c) => st.edit({ type: 'upsertCategory', category: c })"
      @remove="(id) => st.edit({ type: 'removeCategory', id })"
    />

    <ConfirmDialog
      v-if="deleting"
      :title="$gettext('%{name} löschen?', { name: deleting.name })"
      :confirm-label="$gettext('Löschen')"
      @confirm="confirmDelete"
      @cancel="deleting = null"
    />
    <ConfirmDialog
      v-if="blocked"
      :title="blocked"
      :confirm-label="$gettext('OK')"
      :cancel-label="$gettext('Schließen')"
      @confirm="blocked = null"
      @cancel="blocked = null"
    />
  </div>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useGettext } from 'vue3-gettext'
import type { UseStock } from '../composables/useStock'
import { articleUsage, uniqueId } from '../domain/catalogEdit'
import type { Article } from '../domain/types'
import ArticleForm, { type ArticleInput } from './ArticleForm.vue'
import CategoryManager from './CategoryManager.vue'
import ConfirmDialog from './ConfirmDialog.vue'
import StockEntryEditor from './StockEntryEditor.vue'
import UnknownEntries from './UnknownEntries.vue'
import './stockList.css'

/** Reiter „Material“ der Materialliste: Stückzahlen, Notizen, Material anlegen und bearbeiten. */
const props = defineProps<{ st: UseStock }>()

const { $gettext } = useGettext()
const st = props.st
const { entries, catalog, catalogData, loading, canWrite, setQuantity, setNote, removeEntry } = st

const adding = ref(false)
const editing = ref<string | null>(null)
const deleting = ref<Article | null>(null)
/** Meldung, warum ein Artikel nicht gelöscht werden kann */
const blocked = ref<string | null>(null)

function startAdd() {
  adding.value = !adding.value
}

function ensureCategory(input: ArticleInput): string {
  if (!input.newCategory) return input.category
  const id = uniqueId(
    input.newCategory,
    catalog.value.categories.map((c) => c.id)
  )
  st.edit({ type: 'upsertCategory', category: { id, name: input.newCategory } })
  return id
}

function onAdd(input: ArticleInput) {
  const category = ensureCategory(input)
  const id = uniqueId(
    input.name,
    catalog.value.articles.map((a) => a.id)
  )
  st.edit({ type: 'upsertArticle', article: { id, name: input.name, category } })
  if (input.quantity > 0) setQuantity(id, input.quantity)
  adding.value = false
}

function onEdit(id: string, input: ArticleInput) {
  const category = ensureCategory(input)
  st.edit({ type: 'upsertArticle', article: { id, name: input.name, category } })
  editing.value = null
}

function askDelete(article: Article) {
  const used = articleUsage(catalogData.value, article.id)
  if (used.length > 0) {
    blocked.value = $gettext('„%{name}“ wird noch verwendet in: %{where}', {
      name: article.name,
      where: used.join(', ')
    })
    return
  }
  deleting.value = article
}

function confirmDelete() {
  if (deleting.value) st.edit({ type: 'removeArticle', id: deleting.value.id })
  deleting.value = null
}

const query = ref('')

// Filter „Nur vorhandene“: pro Betrachter im Browser gemerkt, Vorgabe aus.
const FILTER_KEY = 'zeltkonfigurator.inventory.onlyAvailable'
function readFilter(): boolean {
  try {
    return localStorage.getItem(FILTER_KEY) === '1'
  } catch {
    return false
  }
}
const onlyAvailable = ref(readFilter())
watch(onlyAvailable, (value) => {
  try {
    localStorage.setItem(FILTER_KEY, value ? '1' : '0')
  } catch {
    // Speicher nicht verfügbar: Der Filter gilt dann nur für diese Sitzung.
  }
})

const groups = computed(() => {
  const q = query.value.trim().toLowerCase()
  return catalog.value.categories
    .map(({ id: category, name: title }) => {
      const categoryMatches = q !== '' && title.toLowerCase().includes(q)
      const articles = catalog.value.articles.filter(
        (a) =>
          a.category === category &&
          (!onlyAvailable.value || quantityOf(a.id) > 0) &&
          (q === '' || categoryMatches || a.name.toLowerCase().includes(q))
      )
      return { category, title, articles }
    })
    .filter((g) => g.articles.length > 0)
})

const unknown = computed(() => {
  const known = new Set(catalog.value.articles.map((a) => a.id))
  const q = query.value.trim().toLowerCase()
  return Object.entries(entries.value)
    .filter(([id]) => !known.has(id))
    .filter(([, e]) => !onlyAvailable.value || e.quantity > 0)
    .filter(([id]) => q === '' || id.toLowerCase().includes(q))
    .map(([id, e]) => ({ id, quantity: e.quantity, note: e.note ?? '' }))
})

const noMatches = computed(
  () => !loading.value && groups.value.length === 0 && unknown.value.length === 0
)

const quantityOf = (id: string): number => entries.value[id]?.quantity ?? 0
const noteOf = (id: string): string => entries.value[id]?.note ?? ''
</script>

<style scoped>
.zk-toolbar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.5rem 1.5rem;
}
.zk-search {
  flex: 1 1 16rem;
}
.zk-search :deep(input) {
  width: 100%;
  box-sizing: border-box;
}
.zk-article-actions {
  display: inline-flex;
  gap: 0.25rem;
}
@media (min-width: 640px) {
  .zk-grow {
    flex: 1 1 100%;
  }
}
</style>
