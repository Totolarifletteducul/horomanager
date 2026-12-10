<script setup lang="ts">
// Changer le propriétaire d'une montre (propriétaire de l'atelier seulement) :
// montre saisie sous le mauvais client, ou vendue / donnée.
import { computed, ref, watch } from 'vue'
import { changerProprietaire, reparationsADeplacer } from '../../actionsMontres'
import { notifier } from '../../composables/notifications'
import { t } from '../../i18n'
import ChoixClient from '../clients/ChoixClient.vue'
import Bouton from '../ui/Bouton.vue'
import Modale from '../ui/Modale.vue'

const ouverte = defineModel<boolean>('ouverte', { default: false })
const props = defineProps<{ montreId: string; clientActuelId: string; clientActuelNom: string; nbReparations: number }>()

const clientId = ref<string | null>(null)
const avecEnCours = ref(true)
const enCours = ref<string[]>([])
const occupe = ref(false)
const nbRestent = computed(() => props.nbReparations - (avecEnCours.value ? enCours.value.length : 0))

watch(ouverte, async (v) => {
  if (!v) return
  clientId.value = null
  avecEnCours.value = true
  enCours.value = await reparationsADeplacer(props.montreId)
})

async function valider() {
  if (!clientId.value) return notifier('erreur', t('montres.deplacer.choisir'))
  if (clientId.value === props.clientActuelId) return notifier('erreur', t('montres.deplacer.meme'))
  occupe.value = true
  try {
    const n = await changerProprietaire(props.montreId, clientId.value, avecEnCours.value)
    notifier('succes', t('montres.deplacer.fait', { n }))
    ouverte.value = false
  } finally { occupe.value = false }
}
</script>

<template>
  <Modale v-model:ouverte="ouverte" :titre="t('montres.deplacer.titre')" large>
    <div class="corps">
      <p>{{ t('montres.deplacer.actuel', { nom: clientActuelNom }) }}</p>
      <ChoixClient v-model="clientId" :libelle="t('montres.deplacer.nouveau')" />
      <label v-if="enCours.length" class="case">
        <input v-model="avecEnCours" type="checkbox" />
        {{ t('montres.deplacer.avecEnCours', { n: enCours.length }) }}
      </label>
      <p v-if="nbRestent > 0" class="aide">{{ t('montres.deplacer.restent', { n: nbRestent, nom: clientActuelNom }) }}</p>
    </div>
    <template #pied>
      <Bouton variante="secondaire" @click="ouverte = false">{{ t('commun.annuler') }}</Bouton>
      <Bouton :desactive="occupe" @click="valider">{{ t('montres.deplacer.bouton') }}</Bouton>
    </template>
  </Modale>
</template>

<style scoped>
.corps { display: flex; flex-direction: column; gap: 0.9rem; }
.corps p { margin: 0; }
.case { display: flex; align-items: center; gap: 0.5rem; min-height: var(--tactile); font-weight: 550; }
.case input { width: 1.2rem; height: 1.2rem; }
</style>
