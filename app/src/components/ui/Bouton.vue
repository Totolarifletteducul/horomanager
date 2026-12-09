<script setup lang="ts">
// Bouton maison : 44 px de haut minimum (utilisable au doigt, avec des gants fins).
withDefaults(
  defineProps<{
    variante?: 'principal' | 'secondaire' | 'discret' | 'danger'
    type?: 'button' | 'submit'
    desactive?: boolean
    large?: boolean
  }>(),
  { variante: 'principal', type: 'button', desactive: false, large: false },
)
</script>

<template>
  <button :type="type" class="bouton" :class="[variante, { large }]" :disabled="desactive">
    <slot />
  </button>
</template>

<style scoped>
.bouton {
  display: inline-flex; align-items: center; justify-content: center; gap: 0.5rem;
  min-height: var(--tactile); padding: 0.55rem 1.1rem;
  border-radius: var(--rayon); border: 1px solid transparent;
  font-weight: 550; cursor: pointer; white-space: nowrap;
  transition: background 0.15s, border-color 0.15s;
}
.bouton:disabled { opacity: 0.5; cursor: not-allowed; }
.large { width: 100%; }
.principal { background: var(--accent); color: var(--accent-texte); }
.principal:hover:not(:disabled) { filter: brightness(1.08); }
.secondaire { background: var(--surface); color: var(--texte); border-color: var(--bord); }
.secondaire:hover:not(:disabled) { background: var(--surface-2); }
.discret { background: transparent; color: var(--texte); }
.discret:hover:not(:disabled) { background: var(--surface-2); }
.danger { background: var(--danger); color: #fff; }
</style>
