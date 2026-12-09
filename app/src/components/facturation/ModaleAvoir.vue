<script setup lang="ts">
// Avoir (propriétaire) : corrige une facture émise. On part des lignes de la
// facture, on garde ce qu'on rembourse ou annule. L'avoir est émis tout de suite.
import { ref, watch } from 'vue'
import { creerEtEmettreAvoir } from '../../actionsFacturation'
import { notifier } from '../../composables/notifications'
import type { LigneEdition } from '../../facturation'
import { t } from '../../i18n'
import { db } from '../../powersync/db'
import Bouton from '../ui/Bouton.vue'
import Modale from '../ui/Modale.vue'
import EditeurLignes from './EditeurLignes.vue'

const ouverte = defineModel<boolean>('ouverte', { default: false })
const props = defineProps<{ factureId: string; devise: string; tauxTva: number }>()
const motif = ref('')
const lignes = ref<LigneEdition[]>([])
const enCours = ref(false)

watch(ouverte, async (v) => {
  if (!v) return
  motif.value = ''
  const source = await db.getAll<LigneEdition>(
    "SELECT 'libre' AS type, libelle, quantite, ABS(prix_unitaire_centimes) AS prix_unitaire_centimes, taux_tva FROM facture_lignes WHERE facture_id = ? AND type <> 'remise' ORDER BY ordre",
    [props.factureId])
  lignes.value = source.map((l, i) => ({ ...l, cle: i }))
})

async function emettre() {
  if (!motif.value.trim()) return notifier('erreur', t('avoirs.motifObligatoire'))
  if (!lignes.value.length || lignes.value.some((l) => !l.libelle.trim() || l.prix_unitaire_centimes < 0)) return notifier('erreur', t('avoirs.lignesInvalides'))
  enCours.value = true
  try {
    await creerEtEmettreAvoir(props.factureId, motif.value.trim(), lignes.value)
    notifier('succes', t('avoirs.emis'))
    ouverte.value = false
  } finally {
    enCours.value = false
  }
}
</script>

<template>
  <Modale v-model:ouverte="ouverte" :titre="t('avoirs.nouveau')" large>
    <div class="corps">
      <p class="aide">{{ t('avoirs.explication') }}</p>
      <label class="champ">{{ t('documents.motif') }}<input v-model="motif" :placeholder="t('avoirs.motifAide')" /></label>
      <EditeurLignes v-model="lignes" :taux-tva="tauxTva" :devise="devise" avoir />
    </div>
    <template #pied>
      <Bouton variante="secondaire" @click="ouverte = false">{{ t('commun.annuler') }}</Bouton>
      <Bouton variante="danger" :desactive="enCours" @click="emettre">{{ t('avoirs.emettre') }}</Bouton>
    </template>
  </Modale>
</template>

<style scoped>
.corps { display: flex; flex-direction: column; gap: 0.9rem; }
.champ { display: flex; flex-direction: column; gap: 0.3rem; font-weight: 550; }
input { min-height: var(--tactile); padding: 0.45rem 0.7rem; border: 1px solid var(--bord); border-radius: var(--rayon); background: var(--surface); font-weight: 400; }
</style>
