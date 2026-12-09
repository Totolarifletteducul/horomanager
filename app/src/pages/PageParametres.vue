<script setup lang="ts">
// Paramètres de l'atelier. Étape B4 : la partie « Facturation » (les autres
// réglages arrivent avec leurs modules). Modifiable par le propriétaire.
import { useQuery } from '@powersync/vue'
import { computed, ref, watch } from 'vue'
import Bouton from '../components/ui/Bouton.vue'
import { notifier } from '../composables/notifications'
import { modifier } from '../donnees'
import { choisirBlocPaiement, formaterIban, ibanValide, normaliserIban } from '../facturation'
import { lireMontant } from '../format'
import { t } from '../i18n'
import { role } from '../session'

type Atelier = { id: string; nom: string; pays: string; devise: string; taux_tva: number; iban: string | null; numero_tva: string | null
  taux_horaire_centimes: number | null; delai_paiement_jours: number; validite_devis_jours: number; mentions_legales: string | null }
const { data } = useQuery<Atelier>('SELECT id, nom, pays, devise, taux_tva, iban, numero_tva, taux_horaire_centimes, delai_paiement_jours, validite_devis_jours, mentions_legales FROM ateliers LIMIT 1')
const a = computed(() => data.value[0] ?? null)
const proprio = computed(() => role.value === 'proprietaire')

const f = ref({ iban: '', numero_tva: '', taux_tva: '', taux_horaire: '', delai: '', validite: '', mentions: '' })
watch(a, (v) => {
  if (!v) return
  f.value = { iban: v.iban ? formaterIban(v.iban) : '', numero_tva: v.numero_tva ?? '', taux_tva: String(v.taux_tva),
    taux_horaire: v.taux_horaire_centimes === null ? '' : (v.taux_horaire_centimes / 100).toFixed(2),
    delai: String(v.delai_paiement_jours), validite: String(v.validite_devis_jours), mentions: v.mentions_legales ?? '' }
}, { immediate: true })

const erreurIban = computed(() => (f.value.iban.trim() && !ibanValide(f.value.iban) ? t('parametres.ibanInvalide') : ''))
const bloc = computed(() => (a.value ? choisirBlocPaiement(a.value.pays, a.value.devise, f.value.iban || null) : 'aucun'))

async function enregistrer() {
  const v = a.value
  if (!v || erreurIban.value) return
  const taux = Number(f.value.taux_tva.replace(',', '.'))
  const delai = Number(f.value.delai)
  const validite = Number(f.value.validite)
  const horaire = f.value.taux_horaire.trim() ? lireMontant(f.value.taux_horaire) : null
  if (!(taux >= 0 && taux < 50) || !(delai >= 0 && delai <= 120) || !(validite >= 1 && validite <= 365) || (f.value.taux_horaire.trim() && horaire === null)) {
    return notifier('erreur', t('parametres.valeursInvalides'))
  }
  const n = await modifier('ateliers', v.id,
    { iban: v.iban, numero_tva: v.numero_tva, taux_tva: v.taux_tva, taux_horaire_centimes: v.taux_horaire_centimes,
      delai_paiement_jours: v.delai_paiement_jours, validite_devis_jours: v.validite_devis_jours, mentions_legales: v.mentions_legales },
    { iban: f.value.iban.trim() ? normaliserIban(f.value.iban) : null, numero_tva: f.value.numero_tva.trim() || null, taux_tva: taux,
      taux_horaire_centimes: horaire, delai_paiement_jours: delai, validite_devis_jours: validite, mentions_legales: f.value.mentions.trim() || null })
  notifier('succes', n ? t('reparations.enregistre') : t('reparations.rienAModifier'))
}
</script>

<template>
  <h1>{{ t('menu.parametres') }}</h1>
  <section v-if="a" class="carte">
    <h2>{{ t('parametres.facturation') }}</h2>
    <p class="aide">{{ a.nom }} · {{ a.pays }} · {{ a.devise }}</p>
    <fieldset :disabled="!proprio">
      <label class="champ">{{ t('parametres.iban') }}<input v-model="f.iban" autocomplete="off" placeholder="CH00 0000 0000 0000 0000 0" /></label>
      <p v-if="erreurIban" class="erreur">{{ erreurIban }}</p>
      <p v-else class="aide">{{ t(`parametres.bloc.${bloc}`) }}</p>
      <div class="grille">
        <label class="champ">{{ t('parametres.numeroTva') }}<input v-model="f.numero_tva" placeholder="CHE-123.456.789 TVA" /></label>
        <label class="champ">{{ t('parametres.tauxTva') }}<input v-model="f.taux_tva" inputmode="decimal" /></label>
        <label class="champ">{{ t('parametres.tauxHoraire', { devise: a.devise }) }}<input v-model="f.taux_horaire" inputmode="decimal" /></label>
        <label class="champ">{{ t('parametres.delaiPaiement') }}<input v-model="f.delai" inputmode="numeric" /></label>
        <label class="champ">{{ t('parametres.validiteDevis') }}<input v-model="f.validite" inputmode="numeric" /></label>
      </div>
      <label class="champ">{{ t('parametres.mentions') }}<textarea v-model="f.mentions" rows="3" :placeholder="t('parametres.mentionsAide')"></textarea></label>
    </fieldset>
    <Bouton v-if="proprio" @click="enregistrer">{{ t('commun.enregistrer') }}</Bouton>
    <p v-else class="aide">{{ t('parametres.reserveProprio') }}</p>
  </section>
</template>

<style scoped>
.carte { display: flex; flex-direction: column; gap: 0.8rem; max-width: 820px; }
h2 { margin: 0; }
fieldset { border: 0; padding: 0; margin: 0; display: flex; flex-direction: column; gap: 0.8rem; }
.grille { display: grid; grid-template-columns: repeat(auto-fill, minmax(220px, 1fr)); gap: 0.8rem; }
.champ { display: flex; flex-direction: column; gap: 0.3rem; font-weight: 550; }
input, textarea { min-height: var(--tactile); padding: 0.45rem 0.7rem; border: 1px solid var(--bord); border-radius: var(--rayon); background: var(--surface); font: inherit; font-weight: 400; }
</style>
