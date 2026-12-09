<script setup lang="ts">
// Liste déroulante dans laquelle on tape pour filtrer (ex. choisir un client
// parmi des centaines). Clavier : flèches, Entrée pour choisir, Échap pour fermer.
import { ChevronDown } from '@lucide/vue'
import { computed, ref, useId } from 'vue'
import { t } from '../../i18n'

export interface Option {
  valeur: string
  libelle: string
  detail?: string
}

const modele = defineModel<string | null>({ default: null })
const props = defineProps<{
  libelle: string
  options: Option[]
  placeholder?: string
  /** Filtrage personnalisé (ex. recherche par téléphone) ; sinon : texte contenu. */
  filtre?: (options: Option[], recherche: string) => Option[]
}>()

const id = useId()
const ouvert = ref(false)
const saisie = ref('')
const actif = ref(0)

const choisie = computed(() => props.options.find((o) => o.valeur === modele.value) ?? null)

function normaliser(texte: string): string {
  return texte.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase()
}

const filtrees = computed(() => {
  if (props.filtre && saisie.value.trim()) return props.filtre(props.options, saisie.value).slice(0, 50)
  const q = normaliser(saisie.value.trim())
  const liste = q
    ? props.options.filter((o) => normaliser(`${o.libelle} ${o.detail ?? ''}`).includes(q))
    : props.options
  return liste.slice(0, 50)
})

function ouvrir() {
  ouvert.value = true
  saisie.value = ''
  actif.value = 0
}

function choisir(o: Option) {
  modele.value = o.valeur
  ouvert.value = false
}

/** Ferme la liste quand le focus sort du composant. */
function quitter(e: FocusEvent) {
  const zone = e.currentTarget as HTMLElement
  if (!zone.contains(e.relatedTarget as Node | null)) ouvert.value = false
}

function clavier(e: KeyboardEvent) {
  if (!ouvert.value && (e.key === 'ArrowDown' || e.key === 'Enter')) {
    ouvrir()
    e.preventDefault()
    return
  }
  if (e.key === 'ArrowDown') actif.value = Math.min(actif.value + 1, filtrees.value.length - 1)
  else if (e.key === 'ArrowUp') actif.value = Math.max(actif.value - 1, 0)
  else if (e.key === 'Enter' && filtrees.value[actif.value]) choisir(filtrees.value[actif.value])
  else if (e.key === 'Escape') ouvert.value = false
  else return
  e.preventDefault()
}
</script>

<template>
  <div class="selecteur" @focusout="quitter">
    <label :for="id">{{ libelle }}</label>
    <div class="zone">
      <input
        :id="id"
        role="combobox"
        :aria-expanded="ouvert"
        :aria-controls="`${id}-liste`"
        :value="ouvert ? saisie : (choisie?.libelle ?? '')"
        :placeholder="placeholder ?? t('commun.rechercher')"
        autocomplete="off"
        @focus="ouvrir"
        @click="ouvrir"
        @input="saisie = ($event.target as HTMLInputElement).value; actif = 0"
        @keydown="clavier"
      />
      <ChevronDown :size="20" class="fleche" aria-hidden="true" />
    </div>
    <ul v-if="ouvert" :id="`${id}-liste`" role="listbox">
      <li
        v-for="(o, i) in filtrees"
        :key="o.valeur"
        role="option"
        :aria-selected="o.valeur === modele"
        :class="{ actif: i === actif }"
        @mousedown.prevent="choisir(o)"
      >
        <span>{{ o.libelle }}</span>
        <small v-if="o.detail">{{ o.detail }}</small>
      </li>
      <li v-if="filtrees.length === 0" class="vide">{{ t('commun.aucunResultat') }}</li>
    </ul>
  </div>
</template>

<style scoped>
.selecteur { position: relative; display: flex; flex-direction: column; gap: 0.3rem; }
label { font-weight: 550; }
.zone { position: relative; }
input {
  width: 100%; min-height: var(--tactile); padding: 0.5rem 2.4rem 0.5rem 0.75rem;
  border: 1px solid var(--bord); border-radius: var(--rayon); background: var(--surface);
}
.fleche { position: absolute; right: 0.7rem; top: 50%; transform: translateY(-50%); color: var(--texte-doux); pointer-events: none; }
ul {
  position: absolute; z-index: 20; top: 100%; left: 0; right: 0; margin: 4px 0 0; padding: 4px;
  list-style: none; max-height: 300px; overflow: auto;
  background: var(--surface); border: 1px solid var(--bord); border-radius: var(--rayon); box-shadow: var(--ombre);
}
li { display: flex; flex-direction: column; padding: 0.6rem 0.75rem; min-height: var(--tactile); border-radius: 6px; cursor: pointer; }
li.actif, li:hover { background: var(--accent-doux); }
li small { color: var(--texte-doux); }
li.vide { color: var(--texte-doux); cursor: default; }
</style>
