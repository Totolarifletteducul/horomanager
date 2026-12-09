<script setup lang="ts">
// Paiements d'une facture (et acomptes de la réparation) : espèces, carte,
// TWINT, virement ; paiement partiel possible.
import { Trash2 } from '@lucide/vue'
import { computed, ref, watch } from 'vue'
import { enregistrerPaiement, MODES_PAIEMENT, supprimerPaiement, type ModePaiement } from '../../actionsFacturation'
import { notifier } from '../../composables/notifications'
import { etatPaiement, resteAPayer } from '../../facturation'
import { formaterDate, formaterMontant, lireMontant } from '../../format'
import { t } from '../../i18n'
import { role } from '../../session'
import Bouton from '../ui/Bouton.vue'

export interface PaiementAffiche { id: string; mode: string; montant_centimes: number; recu_le: string; facture_id: string | null; note: string | null }
const props = defineProps<{ factureId: string | null; reparationId: string | null; aPayer: number; avoirs: number; devise: string; paiements: PaiementAffiche[] }>()

const paye = computed(() => props.paiements.reduce((s, p) => s + p.montant_centimes, 0))
const reste = computed(() => resteAPayer(props.aPayer, paye.value, props.avoirs))
const etat = computed(() => etatPaiement(props.aPayer - props.avoirs, paye.value))

const mode = ref<ModePaiement>('carte')
const montant = ref('')
watch(reste, (r) => { montant.value = r > 0 ? (r / 100).toFixed(2) : '' }, { immediate: true })

async function ajouter() {
  const c = lireMontant(montant.value)
  if (!c) return notifier('erreur', t('paiements.montantInvalide'))
  await enregistrerPaiement({ factureId: props.factureId, reparationId: props.reparationId, mode: mode.value, montantCentimes: c })
  notifier('succes', t('paiements.enregistre'))
}
</script>

<template>
  <div class="paiements">
    <p class="etat" :class="etat">{{ t(`paiements.etat.${etat}`) }} — {{ t('paiements.reste') }} : <strong>{{ formaterMontant(reste, devise) }}</strong></p>
    <ul v-if="paiements.length">
      <li v-for="p in paiements" :key="p.id">
        {{ formaterDate(p.recu_le) }} · {{ t(`paiements.modes.${p.mode}`) }} · <strong>{{ formaterMontant(p.montant_centimes, devise) }}</strong>
        <small v-if="!p.facture_id"> ({{ t('paiements.acompte') }})</small>
        <button v-if="role === 'proprietaire'" type="button" class="suppr" :aria-label="t('paiements.supprimer')" @click="supprimerPaiement(p.id)"><Trash2 :size="16" /></button>
      </li>
    </ul>
    <form v-if="reste > 0" class="ajout" @submit.prevent="ajouter">
      <select v-model="mode" :aria-label="t('paiements.mode')"><option v-for="m in MODES_PAIEMENT" :key="m" :value="m">{{ t(`paiements.modes.${m}`) }}</option></select>
      <input v-model="montant" inputmode="decimal" :aria-label="t('paiements.montant')" />
      <Bouton type="submit">{{ t('paiements.encaisser') }}</Bouton>
    </form>
  </div>
</template>

<style scoped>
.paiements { display: flex; flex-direction: column; gap: 0.6rem; }
.etat { margin: 0; }
.etat.payee { color: var(--succes); }
.etat.non_payee, .etat.partielle { color: var(--erreur, #c0392b); }
ul { margin: 0; padding-left: 1.2rem; }
.suppr { border: 0; background: none; color: var(--texte); cursor: pointer; min-width: 32px; min-height: 32px; vertical-align: middle; }
.ajout { display: flex; gap: 0.5rem; flex-wrap: wrap; }
select, input { min-height: var(--tactile); padding: 0.4rem 0.7rem; border: 1px solid var(--bord); border-radius: var(--rayon); background: var(--surface); }
input { width: 8rem; }
</style>
