<script setup lang="ts">
// Champ de saisie avec son libellé, son aide et son message d'erreur.
import { useId } from 'vue'

const modele = defineModel<string>({ default: '' })
withDefaults(
  defineProps<{
    libelle: string
    type?: string
    aide?: string
    erreur?: string
    requis?: boolean
    autocomplete?: string
    placeholder?: string
  }>(),
  { type: 'text' },
)
const id = useId()
</script>

<template>
  <div class="champ">
    <label :for="id">{{ libelle }}<span v-if="requis" aria-hidden="true"> *</span></label>
    <input
      :id="id"
      v-model="modele"
      :type="type"
      :required="requis"
      :autocomplete="autocomplete"
      :placeholder="placeholder"
      :aria-invalid="erreur ? 'true' : undefined"
      :aria-describedby="erreur || aide ? `${id}-info` : undefined"
    />
    <p v-if="erreur || aide" :id="`${id}-info`" :class="erreur ? 'erreur' : 'aide'">{{ erreur || aide }}</p>
  </div>
</template>

<style scoped>
.champ { display: flex; flex-direction: column; gap: 0.3rem; }
label { font-weight: 550; }
input {
  min-height: var(--tactile); padding: 0.5rem 0.75rem;
  border: 1px solid var(--bord); border-radius: var(--rayon);
  background: var(--surface); font-size: 1rem;
}
input[aria-invalid='true'] { border-color: var(--danger); }
p { margin: 0; }
</style>
