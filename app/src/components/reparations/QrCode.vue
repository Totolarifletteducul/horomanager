<script setup lang="ts">
// QR code dessiné localement (librairie qrcode, aucun service externe).
import QRCode from 'qrcode'
import { ref, watchEffect } from 'vue'

const props = withDefaults(defineProps<{ texte: string; taille?: number }>(), { taille: 120 })
const svg = ref('')
watchEffect(async () => {
  svg.value = await QRCode.toString(props.texte, { type: 'svg', margin: 0, errorCorrectionLevel: 'M' })
})
</script>

<template>
  <!-- eslint-disable-next-line vue/no-v-html : SVG produit localement par la librairie -->
  <div class="qr" :style="{ width: `${taille}px`, height: `${taille}px` }" v-html="svg"></div>
</template>

<style scoped>
.qr :deep(svg) { width: 100%; height: 100%; display: block; }
</style>
