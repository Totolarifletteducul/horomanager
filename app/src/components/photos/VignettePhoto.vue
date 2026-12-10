<script setup lang="ts">
// Une photo : fichier local si présent sur ce poste, sinon lue en ligne.
import { ImageOff } from '@lucide/vue'
import { ref, watch } from 'vue'
import { t } from '../../i18n'
import { urlPhoto } from '../../photos/file'

const props = defineProps<{ id: string; cle: string; legende?: string | null; grande?: boolean }>()
const url = ref<string | null>(null)
const charge = ref(false)
watch(() => [props.id, props.cle], async () => {
  charge.value = false
  url.value = await urlPhoto(props.id, props.cle)
  charge.value = true
}, { immediate: true })
</script>

<template>
  <img v-if="url" :src="url" :alt="legende || t('photos.photo')" :class="{ grande }" loading="lazy" />
  <div v-else class="absente" :class="{ grande }"><ImageOff :size="22" aria-hidden="true" /><small>{{ charge ? t('photos.indisponible') : t('commun.chargement') }}</small></div>
</template>

<style scoped>
img, .absente { width: 100%; aspect-ratio: 4 / 3; object-fit: cover; border-radius: var(--rayon); background: var(--surface-2, rgba(127,127,127,0.1)); display: block; }
img.grande, .absente.grande { aspect-ratio: auto; max-height: 75vh; object-fit: contain; }
.absente { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 0.3rem; opacity: 0.7; text-align: center; }
</style>
