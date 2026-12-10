<script setup lang="ts">
// Rétablir une réparation annulée par erreur (propriétaire seulement, vérifié
// aussi par la base). La fiche revient à son statut d'avant l'annulation, ou
// à un autre statut de travail ; la raison est notée dans l'historique.
import { computed, ref, watch } from 'vue'
import { changerStatut } from '../../actionsReparation'
import { notifier } from '../../composables/notifications'
import { t } from '../../i18n'
import { libelleStatut, STATUTS, type Statut } from '../../statuts'
import Bouton from '../ui/Bouton.vue'
import Modale from '../ui/Modale.vue'

const ouverte = defineModel<boolean>('ouverte', { default: false })
const props = defineProps<{ reparationId: string; statutAvantAnnulation: string | null }>()

// On rétablit dans un statut « de travail » : ni annulée, ni rendue
const CHOIX = computed<Statut[]>(() => STATUTS.filter((s) => s !== 'annulee' && s !== 'rendue'))
const cible = ref<Statut>('recue')
const raison = ref('')

watch(ouverte, (v) => {
  if (!v) return
  raison.value = ''
  const avant = props.statutAvantAnnulation as Statut | null
  cible.value = avant && CHOIX.value.includes(avant) ? avant : 'recue'
})

async function valider() {
  if (!raison.value.trim()) return notifier('erreur', t('reparations.retablir.raisonRequise'))
  await changerStatut(props.reparationId, cible.value, `${t('reparations.retablir.prefixe')} ${raison.value.trim()}`)
  notifier('succes', t('reparations.retablir.fait', { statut: libelleStatut(cible.value) }))
  ouverte.value = false
}
</script>

<template>
  <Modale v-model:ouverte="ouverte" :titre="t('reparations.retablir.titre')">
    <div class="corps">
      <label class="champ">{{ t('reparations.retablir.statut') }}
        <select v-model="cible">
          <option v-for="s in CHOIX" :key="s" :value="s">{{ libelleStatut(s) }}</option>
        </select>
      </label>
      <label class="champ">{{ t('reparations.retablir.raison') }}
        <input v-model="raison" :placeholder="t('reparations.retablir.raisonAide')" />
      </label>
      <p class="aide">{{ t('reparations.retablir.pieces') }}</p>
    </div>
    <template #pied>
      <Bouton variante="secondaire" @click="ouverte = false">{{ t('commun.annuler') }}</Bouton>
      <Bouton @click="valider">{{ t('reparations.retablir.bouton') }}</Bouton>
    </template>
  </Modale>
</template>

<style scoped>
.corps { display: flex; flex-direction: column; gap: 0.9rem; }
.champ { display: flex; flex-direction: column; gap: 0.3rem; font-weight: 550; }
select, input { min-height: var(--tactile); padding: 0.45rem 0.7rem; border: 1px solid var(--bord); border-radius: var(--rayon); background: var(--surface); font-weight: 400; font: inherit; }
</style>
