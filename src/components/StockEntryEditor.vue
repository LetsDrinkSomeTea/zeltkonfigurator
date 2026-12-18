<template>
  <div class="zk-qty">
    <oc-button
      size="large"
      :aria-label="$gettext('%{name}: eins weniger', { name })"
      :disabled="quantity <= 0"
      @click="emit('quantity', quantity - 1)"
    >
      <oc-icon name="subtract" />
    </oc-button>
    <oc-text-input
      :id="`zk-qty-${articleId}`"
      class="zk-qty-input"
      type="number"
      min="0"
      step="1"
      inputmode="numeric"
      :label="$gettext('%{name}: Stückzahl', { name })"
      :model-value="String(quantity)"
      @change="onQuantity"
    >
      <template #label>
        <label class="ext:sr-only" :for="`zk-qty-${articleId}`">{{
          $gettext('%{name}: Stückzahl', { name })
        }}</label>
      </template>
    </oc-text-input>
    <oc-button
      size="large"
      :aria-label="$gettext('%{name}: eins mehr', { name })"
      @click="emit('quantity', quantity + 1)"
    >
      <oc-icon name="add" />
    </oc-button>
  </div>
  <oc-text-input
    v-if="editingNote"
    :id="`zk-note-${articleId}`"
    class="zk-note"
    :label="$gettext('%{name}: Notiz', { name })"
    :default-value="$gettext('Notiz')"
    :model-value="note"
    @change="commitNote"
    @keydown.enter.prevent="onNoteEnter"
    @keydown.esc.stop="cancelNote"
    @focusout="(event: FocusEvent) => commitNote((event.target as HTMLInputElement).value)"
  >
    <template #label>
      <label class="ext:sr-only" :for="`zk-note-${articleId}`">{{
        $gettext('%{name}: Notiz', { name })
      }}</label>
    </template>
  </oc-text-input>
  <button
    v-else
    :id="`zk-note-btn-${articleId}`"
    type="button"
    class="zk-note zk-note-button"
    :class="{ 'zk-note-empty': note === '' }"
    :aria-label="$gettext('%{name}: Notiz bearbeiten', { name })"
    @click="startNote"
  >
    {{ note || $gettext('Notiz hinzufügen') }}
  </button>
</template>

<script setup lang="ts">
import { nextTick, ref } from 'vue'
import { normalizeQuantity } from '../domain/stockOps'

/** Stückzahl (− / Eingabe / +) und Notiz eines Materials in der Materialliste. */
const props = defineProps<{
  articleId: string
  name: string
  quantity: number
  note: string
}>()
const emit = defineEmits<{
  quantity: [quantity: number]
  note: [note: string]
}>()

const editingNote = ref(false)

function onQuantity(value: string) {
  const quantity = value.trim() === '' ? NaN : Number(value)
  emit('quantity', quantity)
  // Ungültige Eingaben (leer, negativ, Dezimalzahl) im Feld auf den normalisierten Wert zurücksetzen.
  const input = document.getElementById(`zk-qty-${props.articleId}`) as HTMLInputElement | null
  if (input) {
    input.value = String(normalizeQuantity(quantity))
  }
}

/** Öffnet das Notizfeld und setzt den Fokus hinein. */
async function startNote() {
  editingNote.value = true
  await nextTick()
  document.getElementById(`zk-note-${props.articleId}`)?.focus()
}

/** Speichert die Notiz und schließt das Feld; doppelte Auslöser (change, blur) sind wirkungslos. */
function commitNote(value: string) {
  if (!editingNote.value) return
  editingNote.value = false
  emit('note', value)
}

function focusNoteButton() {
  void nextTick(() => document.getElementById(`zk-note-btn-${props.articleId}`)?.focus())
}

function onNoteEnter(event: KeyboardEvent) {
  commitNote((event.target as HTMLInputElement).value)
  focusNoteButton()
}

function cancelNote() {
  if (!editingNote.value) return
  editingNote.value = false
  focusNoteButton()
}
</script>

<style scoped>
.zk-qty {
  display: flex;
  align-items: center;
  gap: 0.5rem;
}
.zk-qty-input {
  width: 5rem;
}
.zk-qty-input :deep(input),
.zk-note :deep(input) {
  width: 100%;
  box-sizing: border-box;
}
.zk-qty-input :deep(input) {
  text-align: center;
}
.zk-note-button {
  min-height: 44px;
  padding: 0.25rem 0.5rem;
  text-align: left;
  background: none;
  border: 1px dashed var(--oc-role-outline, #888);
  border-radius: 0.25rem;
  color: inherit;
  font: inherit;
  cursor: pointer;
}
.zk-note-empty {
  color: var(--oc-role-on-surface-variant, inherit);
}
@media (min-width: 640px) {
  .zk-note {
    flex: 1 1 30%;
  }
}
</style>
