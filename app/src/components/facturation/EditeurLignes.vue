<script setup lang="ts">
// Lignes d'un devis, d'une facture ou d'un avoir : prestations du catalogue,
// pièces du stock (prix de vente), lignes libres, remise. Totaux en direct,
// calculés comme le serveur (facturation.ts).
import { useQuery } from '@powersync/vue'
import { ArrowDown, ArrowUp, Trash2 } from '@lucide/vue'
import { computed, ref } from 'vue'
import { formaterMontant, lireMontant } from '../../format'
import { htLigne, ligneRemisePourcent, montantAPayer, totaux, tvaParTaux, type Ligne, type LigneEdition } from '../../facturation'
import { t } from '../../i18n'
import Bouton from '../ui/Bouton.vue'
import SelecteurRecherche from '../ui/SelecteurRecherche.vue'

const lignes = defineModel<LigneEdition[]>({ required: true })
const props = withDefaults(defineProps<{ tauxTva: number; devise: string; lectureSeule?: boolean; avoir?: boolean }>(), { lectureSeule: false, avoir: false })

let compteur = 0
const nouvelleCle = () => Date.now() + compteur++

const { data: prestations } = useQuery<{ id: string; libelle: string; prix_centimes: number }>(
  'SELECT id, libelle, prix_centimes FROM prestations WHERE actif = 1 ORDER BY libelle')
const { data: pieces } = useQuery<{ id: string; designation: string; reference: string | null; prix_vente_centimes: number | null }>(
  'SELECT id, designation, reference, prix_vente_centimes FROM pieces WHERE actif = 1 ORDER BY designation')

const choixPrestation = ref<string | null>(null)
const choixPiece = ref<string | null>(null)
const remise = ref('')

function ajouter(l: Ligne) {
  lignes.value = [...lignes.value, { ...l, cle: nouvelleCle() }]
}
function ajouterPrestation(id: string | null) {
  const p = prestations.value.find((x) => x.id === id)
  if (p) ajouter({ type: 'prestation', prestation_id: p.id, libelle: p.libelle, quantite: 1, prix_unitaire_centimes: p.prix_centimes, taux_tva: props.tauxTva })
  choixPrestation.value = null
}
function ajouterPiece(id: string | null) {
  const p = pieces.value.find((x) => x.id === id)
  if (p) ajouter({ type: 'piece', piece_id: p.id, libelle: [p.designation, p.reference].filter(Boolean).join(' — '), quantite: 1, prix_unitaire_centimes: p.prix_vente_centimes ?? 0, taux_tva: props.tauxTva })
  choixPiece.value = null
}
function ajouterLibre() {
  ajouter({ type: 'libre', libelle: '', quantite: 1, prix_unitaire_centimes: 0, taux_tva: props.tauxTva })
}
function ajouterRemise() {
  const pc = Number(remise.value.replace(',', '.'))
  if (!(pc > 0 && pc <= 100)) return
  ajouter(ligneRemisePourcent(lignes.value, pc, props.tauxTva, t('facturation.remiseLibelle', { pc })))
  remise.value = ''
}
function retirer(i: number) {
  lignes.value = lignes.value.filter((_, j) => j !== i)
}
function deplacer(i: number, sens: -1 | 1) {
  const l = [...lignes.value]
  const j = i + sens
  if (j < 0 || j >= l.length) return
  ;[l[i], l[j]] = [l[j], l[i]]
  lignes.value = l
}
function changerPrix(l: LigneEdition, texte: string) {
  const negatif = texte.trim().startsWith('-')
  const v = lireMontant(texte.replace('-', ''))
  if (v !== null) l.prix_unitaire_centimes = negatif || l.type === 'remise' ? -Math.abs(v) : v
}
function changerQuantite(l: LigneEdition, texte: string) {
  const v = Number(texte.replace(',', '.'))
  if (v > 0) l.quantite = Math.round(v * 100) / 100
}

const tot = computed(() => totaux(lignes.value))
const aPayer = computed(() => montantAPayer(tot.value.ttc, props.devise))
const parTaux = computed(() => tvaParTaux(lignes.value))
const optionsPrestations = computed(() => prestations.value.map((p) => ({ valeur: p.id, libelle: p.libelle, detail: formaterMontant(p.prix_centimes, props.devise) })))
const optionsPieces = computed(() => pieces.value.map((p) => ({ valeur: p.id, libelle: p.designation, detail: [p.reference, p.prix_vente_centimes === null ? null : formaterMontant(p.prix_vente_centimes, props.devise)].filter(Boolean).join(' · ') })))
const prix = (c: number) => (c / 100).toFixed(2)
</script>

<template>
  <div class="editeur">
    <table>
      <thead>
        <tr>
          <th>{{ t('documents.designation') }}</th><th class="num">{{ t('documents.quantite') }}</th>
          <th class="num">{{ t('documents.prixUnitaire') }}</th><th class="num">{{ t('documents.tva') }}</th>
          <th class="num">{{ t('documents.total') }}</th><th v-if="!lectureSeule"></th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="(l, i) in lignes" :key="l.cle" :class="{ remise: l.type === 'remise' }">
          <td>
            <span v-if="lectureSeule">{{ l.libelle }}</span>
            <input v-else v-model="l.libelle" :aria-label="t('documents.designation')" :placeholder="t('facturation.libelleAide')" />
          </td>
          <td class="num">
            <span v-if="lectureSeule">{{ l.quantite }}</span>
            <input v-else :value="l.quantite" inputmode="decimal" class="court" :aria-label="t('documents.quantite')" @change="changerQuantite(l, ($event.target as HTMLInputElement).value)" />
          </td>
          <td class="num">
            <span v-if="lectureSeule">{{ prix(l.prix_unitaire_centimes) }}</span>
            <input v-else :value="prix(l.prix_unitaire_centimes)" inputmode="decimal" class="moyen" :aria-label="t('documents.prixUnitaire')" @change="changerPrix(l, ($event.target as HTMLInputElement).value)" />
          </td>
          <td class="num">{{ l.taux_tva }} %</td>
          <td class="num">{{ prix(htLigne(l)) }}</td>
          <td v-if="!lectureSeule" class="actions">
            <button type="button" :aria-label="t('facturation.monter')" :disabled="i === 0" @click="deplacer(i, -1)"><ArrowUp :size="16" /></button>
            <button type="button" :aria-label="t('facturation.descendre')" :disabled="i === lignes.length - 1" @click="deplacer(i, 1)"><ArrowDown :size="16" /></button>
            <button type="button" :aria-label="t('facturation.retirer')" @click="retirer(i)"><Trash2 :size="16" /></button>
          </td>
        </tr>
        <tr v-if="!lignes.length"><td colspan="6" class="aide">{{ t('facturation.aucuneLigne') }}</td></tr>
      </tbody>
    </table>

    <div v-if="!lectureSeule" class="ajouts">
      <template v-if="!avoir">
        <SelecteurRecherche :model-value="choixPrestation" :libelle="t('facturation.ajouterPrestation')" :options="optionsPrestations" @update:model-value="ajouterPrestation" />
        <SelecteurRecherche :model-value="choixPiece" :libelle="t('facturation.ajouterPiece')" :options="optionsPieces" @update:model-value="ajouterPiece" />
      </template>
      <Bouton variante="secondaire" @click="ajouterLibre">{{ t('facturation.ajouterLibre') }}</Bouton>
      <div v-if="!avoir" class="remise-saisie">
        <input v-model="remise" inputmode="decimal" :placeholder="t('facturation.remisePc')" :aria-label="t('facturation.remisePc')" @keydown.enter.prevent="ajouterRemise" />
        <Bouton variante="secondaire" @click="ajouterRemise">{{ t('facturation.ajouterRemise') }}</Bouton>
      </div>
    </div>

    <dl class="totaux">
      <dt>{{ t('documents.totalHt') }}</dt><dd>{{ formaterMontant(tot.ht, devise) }}</dd>
      <template v-for="v in parTaux" :key="v.taux"><dt>{{ t('facturation.tvaTaux', { taux: v.taux }) }}</dt><dd>{{ formaterMontant(v.tva, devise) }}</dd></template>
      <template v-if="aPayer !== tot.ttc"><dt>{{ t('documents.arrondi') }}</dt><dd>{{ formaterMontant(aPayer - tot.ttc, devise) }}</dd></template>
      <dt class="fort">{{ t('documents.totalTtc') }}</dt><dd class="fort">{{ formaterMontant(aPayer, devise) }}</dd>
    </dl>
  </div>
</template>

<style scoped>
.editeur { display: flex; flex-direction: column; gap: 0.8rem; }
table { width: 100%; border-collapse: collapse; }
th, td { padding: 0.35rem 0.4rem; border-bottom: 1px solid var(--bord); text-align: left; vertical-align: middle; }
th { font-size: 0.85rem; opacity: 0.75; }
.num { text-align: right; white-space: nowrap; }
td input { width: 100%; min-height: 40px; padding: 0.3rem 0.5rem; border: 1px solid var(--bord); border-radius: var(--rayon); background: var(--surface); font: inherit; }
td.num input { text-align: right; }
.court { width: 4.5rem !important; }
.moyen { width: 7rem !important; }
.remise td { font-style: italic; }
.actions { white-space: nowrap; }
.actions button { min-width: 36px; min-height: 36px; border: 0; background: none; color: var(--texte); cursor: pointer; }
.actions button:disabled { opacity: 0.3; }
.ajouts { display: flex; flex-wrap: wrap; gap: 0.6rem; align-items: flex-end; }
.ajouts > * { min-width: 14rem; }
.remise-saisie { display: flex; gap: 0.4rem; min-width: auto !important; }
.remise-saisie input { width: 7rem; min-height: var(--tactile); padding: 0.4rem 0.6rem; border: 1px solid var(--bord); border-radius: var(--rayon); background: var(--surface); }
.totaux { display: grid; grid-template-columns: auto auto; justify-content: end; gap: 0.25rem 1.5rem; margin: 0; }
.totaux dd { margin: 0; text-align: right; font-variant-numeric: tabular-nums; }
.fort { font-weight: 700; font-size: 1.1rem; }
</style>
