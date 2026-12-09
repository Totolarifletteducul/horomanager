<script setup lang="ts" generic="T extends Record<string, unknown>">
// Tableau dont on trie les colonnes en cliquant sur leur titre.
// Contenu personnalisé d'une cellule : <template #cellule-statut="{ ligne }">…</template>
import { ArrowDown, ArrowUp, ArrowUpDown } from '@lucide/vue'
import { computed, ref } from 'vue'
import { t } from '../../i18n'
import { trier, type Sens } from '../../tri'

export interface Colonne {
  cle: string
  titre: string
  triable?: boolean
  alignement?: 'gauche' | 'droite'
}

const props = defineProps<{ colonnes: Colonne[]; lignes: readonly T[]; cleLigne?: string }>()
const emit = defineEmits<{ choisir: [ligne: T] }>()

const triCle = ref<string | null>(null)
const triSens = ref<Sens>('asc')

function changerTri(colonne: Colonne) {
  if (colonne.triable === false) return
  if (triCle.value === colonne.cle) triSens.value = triSens.value === 'asc' ? 'desc' : 'asc'
  else {
    triCle.value = colonne.cle
    triSens.value = 'asc'
  }
}

const lignesTriees = computed(() =>
  triCle.value ? trier(props.lignes, triCle.value as keyof T, triSens.value) : props.lignes,
)

function triAria(cle: string): 'ascending' | 'descending' | 'none' {
  if (triCle.value !== cle) return 'none'
  return triSens.value === 'asc' ? 'ascending' : 'descending'
}
</script>

<template>
  <div class="cadre">
    <table>
      <thead>
        <tr>
          <th
            v-for="c in colonnes"
            :key="c.cle"
            :aria-sort="triAria(c.cle)"
            :class="{ droite: c.alignement === 'droite' }"
          >
            <button v-if="c.triable !== false" class="titre" :aria-label="t('tableau.trierPar', { colonne: c.titre })" @click="changerTri(c)">
              {{ c.titre }}
              <ArrowUp v-if="triCle === c.cle && triSens === 'asc'" :size="16" />
              <ArrowDown v-else-if="triCle === c.cle" :size="16" />
              <ArrowUpDown v-else :size="16" class="discret" />
            </button>
            <span v-else>{{ c.titre }}</span>
          </th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="(ligne, i) in lignesTriees" :key="String(ligne[cleLigne ?? 'id'] ?? i)" tabindex="0"
            @click="emit('choisir', ligne)" @keydown.enter="emit('choisir', ligne)">
          <td v-for="c in colonnes" :key="c.cle" :class="{ droite: c.alignement === 'droite' }">
            <slot :name="`cellule-${c.cle}`" :ligne="ligne">{{ ligne[c.cle] ?? '' }}</slot>
          </td>
        </tr>
        <tr v-if="lignes.length === 0">
          <td :colspan="colonnes.length" class="vide">{{ t('tableau.vide') }}</td>
        </tr>
      </tbody>
    </table>
  </div>
</template>

<style scoped>
.cadre { overflow-x: auto; }
table { width: 100%; border-collapse: collapse; }
th { text-align: left; font-weight: 600; color: var(--texte-doux); border-bottom: 2px solid var(--bord); padding: 0; }
th > span { display: block; padding: 0.6rem 0.75rem; }
.titre {
  display: inline-flex; align-items: center; gap: 0.35rem; width: 100%;
  min-height: var(--tactile); padding: 0.5rem 0.75rem;
  border: 0; background: transparent; font-weight: 600; color: inherit; cursor: pointer; text-align: left;
}
.titre:hover { color: var(--texte); }
.discret { opacity: 0.4; }
td { padding: 0.65rem 0.75rem; border-bottom: 1px solid var(--bord); }
tbody tr { cursor: pointer; }
tbody tr:hover, tbody tr:focus-visible { background: var(--surface-2); }
.droite { text-align: right; }
.droite .titre { justify-content: flex-end; }
.vide { text-align: center; color: var(--texte-doux); padding: 1.5rem; cursor: default; }
</style>
