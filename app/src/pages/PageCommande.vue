<script setup lang="ts">
// Commande fournisseur : brouillon (lignes modifiables) -> envoyée (PDF par
// email) -> réception (partielle ou complète). La base crée les entrées de
// stock et débloque les réparations concernées à la synchronisation.
import { useQuery } from '@powersync/vue'
import { ArrowLeft, FileText, Mail, Send, Trash2 } from '@lucide/vue'
import { computed, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { ajouterACommande, changerStatutCommande, modifierLigneCommande, noterReception, retirerLigneCommande } from '../actionsStock'
import { ErreurApi } from '../api'
import Bouton from '../components/ui/Bouton.vue'
import SelecteurRecherche from '../components/ui/SelecteurRecherche.vue'
import { notifier } from '../composables/notifications'
import { formaterDate, formaterMontant, lireMontant } from '../format'
import { t } from '../i18n'
import { envoyerPdf, voirPdf } from '../pdf/actions'
import { voitMarges } from '../roles'
import { role } from '../session'
import { statutReception } from '../stock'

const props = defineProps<{ id: string }>()
const router = useRouter()
const params = computed(() => [props.id])
const peutModifier = computed(() => role.value !== 'comptoir')

const { data: cmds } = useQuery<{ id: string; numero: string | null; statut: string; fournisseur_id: string; fournisseur: string; email: string | null; envoyee_le: string | null; recue_le: string | null; notes: string | null }>(
  `SELECT c.id, c.numero, c.statut, c.fournisseur_id, f.nom AS fournisseur, f.email, c.envoyee_le, c.recue_le, c.notes
     FROM commandes_fournisseurs c JOIN fournisseurs f ON f.id = c.fournisseur_id WHERE c.id = ?`, params)
const c = computed(() => cmds.value[0] ?? null)
const { data: lignes } = useQuery<{ id: string; piece_id: string; designation: string; reference: string | null; quantite_commandee: number; quantite_recue: number; prix_unitaire_centimes: number | null; reparation_id: string | null; numero_reparation: string | null }>(
  `SELECT l.id, l.piece_id, p.designation, COALESCE(pf.reference_fournisseur, p.reference) AS reference, l.quantite_commandee, l.quantite_recue,
          l.prix_unitaire_centimes, l.reparation_id, r.numero AS numero_reparation
     FROM commande_lignes l JOIN pieces p ON p.id = l.piece_id
     JOIN commandes_fournisseurs c ON c.id = l.commande_id
     LEFT JOIN pieces_fournisseurs pf ON pf.piece_id = l.piece_id AND pf.fournisseur_id = c.fournisseur_id
     LEFT JOIN reparations r ON r.id = l.reparation_id
    WHERE l.commande_id = ? ORDER BY l.created_at`, params)
const { data: pieces } = useQuery<{ id: string; designation: string; reference: string | null }>('SELECT id, designation, reference FROM pieces WHERE actif = 1 ORDER BY designation')

const brouillon = computed(() => c.value?.statut === 'brouillon')
const enReception = computed(() => c.value?.statut === 'envoyee' || c.value?.statut === 'recue_partiellement')
const total = computed(() => lignes.value.reduce((s, l) => s + l.quantite_commandee * (l.prix_unitaire_centimes ?? 0), 0))
const etatLocal = computed(() => statutReception(lignes.value))

// Ajout d'une ligne (brouillon)
const choix = ref<string | null>(null)
async function ajouter(id: string | null) {
  if (!id || !c.value) return
  await ajouterACommande(c.value.fournisseur_id, { piece_id: id, quantite: 1, prix_unitaire_centimes: null })
  choix.value = null
}
async function changerLigne(l: (typeof lignes.value)[number], champ: 'q' | 'p', texte: string) {
  const q = champ === 'q' ? Number(texte) : l.quantite_commandee
  const p = champ === 'p' ? (texte.trim() ? lireMontant(texte) : null) : l.prix_unitaire_centimes
  if (!Number.isInteger(q) || q <= 0 || (champ === 'p' && texte.trim() && p === null)) return notifier('erreur', t('stock.quantiteInvalide'))
  await modifierLigneCommande(l.id, q, p)
}

async function envoyer() {
  if (!c.value || !lignes.value.length) return notifier('erreur', t('commandes.vide'))
  await changerStatutCommande(c.value.id, 'envoyee')
  notifier('succes', t('commandes.marqueeEnvoyee'))
}
async function annuler() {
  if (!c.value) return
  await changerStatutCommande(c.value.id, 'annulee')
  notifier('succes', t('commandes.annulee'))
}
const envoiEnCours = ref(false)
async function email() {
  if (!c.value) return
  envoiEnCours.value = true
  try {
    notifier('succes', t('facturation.emailEnvoye', { email: await envoyerPdf('commande', c.value.id) }))
  } catch (e) {
    notifier('erreur', e instanceof ErreurApi ? e.message : e instanceof Error && e.message === 'provisoire' ? t('facturation.pasEncoreNumero') : t('facturation.emailEchec'))
  } finally {
    envoiEnCours.value = false
  }
}

// Réception : quantités reçues CUMULÉES par ligne
const recu = ref<Record<string, number>>({})
watch(lignes, (ls) => { for (const l of ls) recu.value[l.id] = Math.max(recu.value[l.id] ?? 0, l.quantite_recue) }, { immediate: true })
function toutRecu() { for (const l of lignes.value) recu.value[l.id] = l.quantite_commandee }
async function enregistrerReception() {
  const changes = lignes.value.filter((l) => (recu.value[l.id] ?? 0) > l.quantite_recue).map((l) => ({ id: l.id, quantite_recue: recu.value[l.id] }))
  if (!changes.length) return notifier('info', t('reparations.rienAModifier'))
  await noterReception(changes)
  notifier('succes', t('commandes.receptionNotee'))
}
</script>

<template>
  <div class="entete">
    <Bouton variante="discret" :aria-label="t('commun.retour')" @click="router.push({ path: '/stock', query: { onglet: 'commandes' } })"><ArrowLeft :size="20" aria-hidden="true" /></Bouton>
    <h1 v-if="c">{{ t('documents.commande') }} {{ c.numero ?? t('commun.provisoire') }} — {{ c.fournisseur }}</h1>
  </div>
  <template v-if="c">
    <p class="statut">{{ t(`commandes.statuts.${c.statut}`) }}
      <template v-if="c.envoyee_le"> · {{ t('stock.envoyeeLe') }} {{ formaterDate(c.envoyee_le) }}</template>
      <template v-if="c.recue_le"> · {{ t('commandes.recueLe') }} {{ formaterDate(c.recue_le) }}</template>
    </p>
    <div class="boutons">
      <Bouton variante="secondaire" @click="voirPdf('commande', c.id)"><FileText :size="16" aria-hidden="true" />{{ t('facturation.pdf') }}</Bouton>
      <template v-if="peutModifier">
        <Bouton v-if="brouillon" @click="envoyer"><Send :size="16" aria-hidden="true" />{{ t('commandes.marquerEnvoyee') }}</Bouton>
        <Bouton v-if="!brouillon && c.statut !== 'annulee'" variante="secondaire" :desactive="envoiEnCours || !c.numero || !c.email" @click="email"><Mail :size="16" aria-hidden="true" />{{ t('commandes.envoyerEmail') }}</Bouton>
        <Bouton v-if="brouillon || (c.statut === 'envoyee' && etatLocal === 'aucune')" variante="danger" @click="annuler">{{ t('commandes.annuler') }}</Bouton>
      </template>
    </div>
    <p v-if="!c.email && !brouillon" class="aide">{{ t('commandes.sansEmail') }}</p>

    <table>
      <thead>
        <tr>
          <th>{{ t('pieces.designation') }}</th><th>{{ t('pieces.reference') }}</th><th>{{ t('commandes.pourReparation') }}</th>
          <th class="num">{{ t('commandes.commande') }}</th><th v-if="voitMarges(role)" class="num">{{ t('stock.prixAchat') }}</th>
          <th v-if="!brouillon" class="num">{{ t('commandes.recu') }}</th><th v-if="brouillon && peutModifier"></th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="l in lignes" :key="l.id">
          <td><RouterLink :to="`/stock/${l.piece_id}`">{{ l.designation }}</RouterLink></td>
          <td>{{ l.reference }}</td>
          <td><RouterLink v-if="l.reparation_id" :to="`/reparations/${l.reparation_id}`">{{ l.numero_reparation ?? t('commun.provisoire') }}</RouterLink></td>
          <td class="num">
            <input v-if="brouillon && peutModifier" :value="l.quantite_commandee" inputmode="numeric" class="qte" @change="changerLigne(l, 'q', ($event.target as HTMLInputElement).value)" />
            <template v-else>{{ l.quantite_commandee }}</template>
          </td>
          <td v-if="voitMarges(role)" class="num">
            <input v-if="brouillon && peutModifier" :value="l.prix_unitaire_centimes === null ? '' : (l.prix_unitaire_centimes / 100).toFixed(2)" inputmode="decimal" class="qte" @change="changerLigne(l, 'p', ($event.target as HTMLInputElement).value)" />
            <template v-else>{{ formaterMontant(l.prix_unitaire_centimes) }}</template>
          </td>
          <td v-if="!brouillon" class="num">
            <input v-if="enReception && peutModifier" v-model.number="recu[l.id]" type="number" :min="l.quantite_recue" :max="l.quantite_commandee * 2" class="qte" :aria-label="t('commandes.recu')" />
            <template v-else>{{ l.quantite_recue }}</template>
          </td>
          <td v-if="brouillon && peutModifier"><button type="button" class="suppr" :aria-label="t('facturation.retirer')" @click="retirerLigneCommande(l.id)"><Trash2 :size="16" /></button></td>
        </tr>
      </tbody>
    </table>
    <p v-if="voitMarges(role) && total" class="total">{{ t('documents.totalIndicatif') }} : <strong>{{ formaterMontant(total) }}</strong></p>

    <div v-if="brouillon && peutModifier" class="ajout">
      <SelecteurRecherche :model-value="choix" :libelle="t('facturation.ajouterPiece')" :options="pieces.map((p) => ({ valeur: p.id, libelle: p.designation, detail: p.reference ?? undefined }))" @update:model-value="ajouter" />
    </div>
    <div v-if="enReception && peutModifier" class="boutons">
      <Bouton variante="secondaire" @click="toutRecu">{{ t('commandes.toutRecu') }}</Bouton>
      <Bouton @click="enregistrerReception">{{ t('commandes.enregistrerReception') }}</Bouton>
    </div>
    <p v-if="enReception" class="aide">{{ t('commandes.receptionAide') }}</p>
  </template>
</template>

<style scoped>
.entete { display: flex; gap: 0.8rem; align-items: center; }
.entete h1 { margin: 0; }
.statut { margin: 0.3rem 0 0.8rem; }
.boutons { display: flex; gap: 0.5rem; flex-wrap: wrap; margin: 0.8rem 0; }
table { width: 100%; border-collapse: collapse; }
th, td { padding: 0.35rem 0.5rem; border-bottom: 1px solid var(--bord); text-align: left; }
th { font-size: 0.85rem; opacity: 0.75; }
.num { text-align: right; }
.qte { width: 6rem; min-height: 40px; padding: 0.3rem 0.5rem; text-align: right; border: 1px solid var(--bord); border-radius: var(--rayon); background: var(--surface); }
.suppr { border: 0; background: none; color: var(--texte); cursor: pointer; min-width: 32px; min-height: 32px; }
.total { text-align: right; }
.ajout { max-width: 28rem; margin-top: 0.8rem; }
</style>
