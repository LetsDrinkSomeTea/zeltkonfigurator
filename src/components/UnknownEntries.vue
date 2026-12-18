<template>
  <section class="ext:mb-6" aria-labelledby="zk-group-unknown">
    <h2 id="zk-group-unknown" class="ext:text-lg ext:font-bold ext:mb-2">
      {{ $gettext('Unbekannte Artikel') }}
      <span class="zk-stock-hint">({{ entries.length }})</span>
    </h2>
    <p class="zk-stock-hint ext:mb-2">
      {{
        $gettext(
          'Diese Einträge stehen in der Datei der Materialliste, gehören aber zu keinem bekannten Material. Sie bleiben beim Speichern erhalten.'
        )
      }}
    </p>
    <ul class="zk-stock-list">
      <li v-for="item in entries" :key="item.id" class="zk-stock-row">
        <div class="zk-stock-name">
          <code>{{ item.id }}</code>
        </div>
        <span class="zk-stock-qty">{{ item.quantity }}</span>
        <span class="zk-stock-note">{{ item.note }}</span>
        <oc-button
          v-if="canWrite"
          size="large"
          class="zk-remove"
          :class="{ 'zk-remove-confirm': confirmRemove === item.id }"
          :aria-label="
            confirmRemove === item.id
              ? $gettext('%{id} wirklich entfernen?', { id: item.id })
              : $gettext('%{id} entfernen', { id: item.id })
          "
          @click="onRemove(item.id)"
          @blur="confirmRemove = null"
          @keydown.esc="confirmRemove = null"
        >
          {{ confirmRemove === item.id ? $gettext('Wirklich entfernen?') : $gettext('Entfernen') }}
        </oc-button>
      </li>
    </ul>
  </section>
</template>

<script setup lang="ts">
import { ref } from 'vue'
import './stockList.css'

/** Einträge der Materialliste ohne bekanntes Material; sie lassen sich nur entfernen. */
defineProps<{
  entries: { id: string; quantity: number; note: string }[]
  canWrite: boolean
}>()
const emit = defineEmits<{ remove: [id: string] }>()

const confirmRemove = ref<string | null>(null)

/** Zweistufiges Entfernen: erster Klick fragt nach, zweiter entfernt den Eintrag. */
function onRemove(id: string) {
  if (confirmRemove.value === id) {
    confirmRemove.value = null
    emit('remove', id)
  } else {
    confirmRemove.value = id
  }
}
</script>

<style scoped>
.zk-remove-confirm {
  background-color: var(--oc-role-error, #b3261e);
  color: var(--oc-role-on-error, #fff);
}
</style>
