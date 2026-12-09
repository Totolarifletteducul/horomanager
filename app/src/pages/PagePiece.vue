<script setup lang="ts">
// Fiche pièce : caractéristiques, fournisseurs et prix, stock, mouvements.
// /stock/nouvelle crée une pièce.
import { useQuery } from '@powersync/vue'
import { ArrowLeft, Trash2 } from '@lucide/vue'
import { computed, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { ajouterACommande, ajouterFournisseurPiece, corrigerStock, entreeStock, retirerFournisseurPiece } from '../actionsStock'
import Bouton from '../components/ui/Bouton.vue'
import { notifier } from '../composables/notifications'
import { creer, modifier } from '../donnees'
import { formaterDate, formaterMontant, lireMontant } from '../format'
import { t } from '../i18n'
import { SQL_PIECES_STOCK, type LignePieceStock } from '../requetes'
import { voitMarges } from '../roles'
import { role } from '../session'

const props = defineProps<{ id: string }>()
const router = useRouter()
const nouvelle = computed(() => props.id === 'nouvelle')
const params = computed(() => [props.id])
const peutModifier = computed(() => role.value !== 'comptoir')

const { data: lignes } = useQuery<LignePieceStock & { notes: string | null }>(`SELECT x.*, p2.notes FROM (${SQL_PIECES_STOCK}) x JOIN pieces p2 ON p2.id = x.id WHERE x.id = ?`, params)
const piece = computed(() => lignes.value[0] ?? null)
const { data: fournisseurs } = useQuery<{ id: string; nom: string }>('SELECT id, nom FROM fournisseurs WHERE actif = 1 ORDER BY nom')
const { data: chez } = useQuery<{ id: string; fournisseur_id: string; nom: string; reference_fournisseur: string | null; prix_achat_centimes: number | null; delai_jours: number | null }>(
  `SELECT pf.id, pf.fournisseur_id, f.nom, pf.reference_fournisseur, pf.prix_achat_centimes, pf.delai_jours
     FROM pieces_fournisseurs pf JOIN fournisseurs f ON f.id = pf.fournisseur_id WHERE pf.piece_id = ? ORDER BY f.nom`, params)
const { data: mouvements } = useQuery<{ id: string; type: string; quantite: number; created_at: string; note: string | null; qui: string | null; reparation_id: string | null; numero: string | null }>(
  `SELECT m.id, m.type, m.quantite, m.created_at, m.note, mb.nom_affiche AS qui, m.reparation_id, r.numero
     FROM mouvements_stock m LEFT JOIN membres mb ON mb.id = m.membre_id LEFT JOIN reparations r ON r.id = m.reparation_id
    WHERE m.piece_id = ? ORDER BY m.created_at DESC LIMIT 200`, params)

const f = ref({ designation: '', reference: '', marque: '', calibres_compatibles: '', emplacement: '', seuil_alerte: '0', prix_achat: '', prix_vente: '', fournisseur_id: '' as string | null, notes: '', actif: true })
const prix = (c: number | null | undefined) => (c === null || c === undefined ? '' : (c / 100).toFixed(2))
watch(piece, (p) => {
  if (!p) return
  f.value = { designation: p.designation, reference: p.reference ?? '', marque: p.marque ?? '', calibres_compatibles: p.calibres_compatibles ?? '',
    emplacement: p.emplacement ?? '', seuil_alerte: String(p.seuil_alerte), prix_achat: prix(p.prix_achat_centimes), prix_vente: prix(p.prix_vente_centimes),
    fournisseur_id: p.fournisseur_id, notes: p.notes ?? '', actif: !!p.actif }
}, { immediate: true })

function valeurs() {
  const seuil = Number(f.value.seuil_alerte)
  const achat = f.value.prix_achat.trim() ? lireMontant(f.value.prix_achat) : null
  const vente = f.value.prix_vente.trim() ? lireMontant(f.value.prix_vente) : null
  if (!f.value.designation.trim() || !(seuil >= 0) || (f.value.prix_achat.trim() && achat === null) || (f.value.prix_vente.trim() && vente === null)) return null
  return { designation: f.value.designation.trim(), reference: f.value.reference.trim() || null, marque: f.value.marque.trim() || null,
    calibres_compatibles: f.value.calibres_compatibles.trim() || null, emplacement: f.value.emplacement.trim() || null, seuil_alerte: Math.round(seuil),
    prix_achat_centimes: achat, prix_vente_centimes: vente, fournisseur_id: f.value.fournisseur_id || null, notes: f.value.notes.trim() || null, actif: f.value.actif ? 1 : 0 }
}
async function enregistrer() {
  const v = valeurs()
  if (!v) return notifier('erreur', t('stock.ficheInvalide'))
  if (nouvelle.value) {
    const id = await creer('pieces', v)
    notifier('succes', t('stock.pieceCreee'))
    router.replace(`/stock/${id}`)
    return
  }
  const p = piece.value
  if (!p) return
  const n = await modifier('pieces', p.id, { designation: p.designation, reference: p.reference, marque: p.marque, calibres_compatibles: p.calibres_compatibles,
    emplacement: p.emplacement, seuil_alerte: p.seuil_alerte, prix_achat_centimes: p.prix_achat_centimes, prix_vente_centimes: p.prix_vente_centimes,
    fournisseur_id: p.fournisseur_id, notes: p.notes, actif: p.actif ? 1 : 0 }, v)
  notifier('succes', n ? t('reparations.enregistre') : t('reparations.rienAModifier'))
}

// Fournisseurs de la pièce
const nf = ref({ fournisseur_id: '' as string, reference: '', prix: '', delai: '' })
async function ajouterFournisseur() {
  if (!piece.value || !nf.value.fournisseur_id) return
  if (chez.value.some((c) => c.fournisseur_id === nf.value.fournisseur_id)) return notifier('erreur', t('stock.dejaFournisseur'))
  await ajouterFournisseurPiece(piece.value.id, nf.value.fournisseur_id, nf.value.reference.trim(), nf.value.prix.trim() ? lireMontant(nf.value.prix) : null,
    nf.value.delai.trim() ? Number(nf.value.delai) : null)
  nf.value = { fournisseur_id: '', reference: '', prix: '', delai: '' }
}

// Mouvements manuels
const mvt = ref({ type: 'entree' as 'entree' | 'correction', quantite: '', note: '' })
async function ajouterMouvement() {
  const q = Number(mvt.value.quantite)
  if (!piece.value || !Number.isInteger(q) || q === 0 || (mvt.value.type === 'entree' && q < 0)) return notifier('erreur', t('stock.quantiteInvalide'))
  if (mvt.value.type === 'correction' && !mvt.value.note.trim()) return notifier('erreur', t('stock.raisonObligatoire'))
  if (mvt.value.type === 'entree') await entreeStock(piece.value.id, q, mvt.value.note.trim())
  else await corrigerStock(piece.value.id, q, mvt.value.note.trim())
  mvt.value = { type: 'entree', quantite: '', note: '' }
  notifier('succes', t('stock.mouvementAjoute'))
}
async function commander() {
  const p = piece.value
  if (!p?.fournisseur_id) return notifier('erreur', t('stock.choisirFournisseurHabituel'))
  const id = await ajouterACommande(p.fournisseur_id, { piece_id: p.id, quantite: Math.max(1, p.seuil_alerte * 2 - (p.physique - p.reserve) - p.en_commande), prix_unitaire_centimes: null })
  router.push(`/commandes/${id}`)
}
</script>

<template>
  <div class="entete">
    <Bouton variante="discret" :aria-label="t('commun.retour')" @click="router.push('/stock')"><ArrowLeft :size="20" aria-hidden="true" /></Bouton>
    <h1>{{ nouvelle ? t('stock.nouvellePiece') : piece?.designation }}</h1>
    <Bouton v-if="!nouvelle && peutModifier && piece" variante="secondaire" @click="commander">{{ t('stock.commander') }}</Bouton>
  </div>
  <div class="grille">
    <section class="carte">
      <h2>{{ t('stock.caracteristiques') }}</h2>
      <fieldset :disabled="!peutModifier">
        <label class="champ">{{ t('pieces.designation') }} *<input v-model="f.designation" /></label>
        <div class="deux">
          <label class="champ">{{ t('pieces.reference') }}<input v-model="f.reference" /></label>
          <label class="champ">{{ t('montres.marque') }}<input v-model="f.marque" /></label>
        </div>
        <label class="champ">{{ t('stock.calibres') }}<input v-model="f.calibres_compatibles" :placeholder="t('stock.calibresAide')" /></label>
        <div class="deux">
          <label class="champ">{{ t('stock.emplacement') }}<input v-model="f.emplacement" :placeholder="t('stock.emplacementAide')" /></label>
          <label class="champ">{{ t('stock.seuil') }}<input v-model="f.seuil_alerte" inputmode="numeric" /></label>
        </div>
        <div class="deux">
          <label v-if="voitMarges(role)" class="champ">{{ t('stock.prixAchat') }}<input v-model="f.prix_achat" inputmode="decimal" /></label>
          <label class="champ">{{ t('stock.prixVente') }}<input v-model="f.prix_vente" inputmode="decimal" /></label>
        </div>
        <label class="champ">{{ t('stock.fournisseurHabituel') }}
          <select v-model="f.fournisseur_id"><option :value="null">—</option><option v-for="x in fournisseurs" :key="x.id" :value="x.id">{{ x.nom }}</option></select>
        </label>
        <label class="champ">{{ t('facturation.notes') }}<textarea v-model="f.notes" rows="2"></textarea></label>
        <label class="case"><input v-model="f.actif" type="checkbox" />{{ t('stock.active') }}</label>
      </fieldset>
      <Bouton v-if="peutModifier" @click="enregistrer">{{ t('commun.enregistrer') }}</Bouton>
    </section>

    <template v-if="piece">
      <section class="carte">
        <h2>{{ t('stock.etat') }}</h2>
        <dl class="chiffres">
          <dt>{{ t('stock.physique') }}</dt><dd>{{ piece.physique }}</dd>
          <dt>{{ t('stock.reserve') }}</dt><dd>{{ piece.reserve }}</dd>
          <dt>{{ t('stock.disponible') }}</dt><dd><strong>{{ piece.physique - piece.reserve }}</strong></dd>
          <dt>{{ t('stock.enCommande') }}</dt><dd>{{ piece.en_commande }}</dd>
        </dl>
        <form v-if="peutModifier" class="mvt" @submit.prevent="ajouterMouvement">
          <select v-model="mvt.type"><option value="entree">{{ t('stock.types.entree') }}</option><option value="correction">{{ t('stock.types.correction') }}</option></select>
          <input v-model="mvt.quantite" inputmode="numeric" :placeholder="mvt.type === 'correction' ? '+2 / -1' : t('pieces.quantite')" class="court" />
          <input v-model="mvt.note" :placeholder="t('stock.raison')" />
          <Bouton type="submit" variante="secondaire">{{ t('stock.ajouterMouvement') }}</Bouton>
        </form>
      </section>

      <section class="carte">
        <h2>{{ t('stock.fournisseursEtPrix') }}</h2>
        <ul class="liste">
          <li v-for="c in chez" :key="c.id">
            <strong>{{ c.nom }}</strong> <span v-if="c.reference_fournisseur">· {{ c.reference_fournisseur }}</span>
            <span v-if="voitMarges(role) && c.prix_achat_centimes !== null">· {{ formaterMontant(c.prix_achat_centimes) }}</span>
            <span v-if="c.delai_jours !== null">· {{ t('stock.delaiJours', { n: c.delai_jours }) }}</span>
            <button v-if="peutModifier" type="button" class="suppr" :aria-label="t('facturation.retirer')" @click="retirerFournisseurPiece(c.id)"><Trash2 :size="16" /></button>
          </li>
          <li v-if="!chez.length" class="aide">{{ t('stock.aucunFournisseur') }}</li>
        </ul>
        <form v-if="peutModifier" class="ajout" @submit.prevent="ajouterFournisseur">
          <select v-model="nf.fournisseur_id" :aria-label="t('stock.fournisseur')"><option value="">{{ t('stock.fournisseur') }}…</option><option v-for="x in fournisseurs" :key="x.id" :value="x.id">{{ x.nom }}</option></select>
          <input v-model="nf.reference" :placeholder="t('stock.refFournisseur')" />
          <input v-if="voitMarges(role)" v-model="nf.prix" inputmode="decimal" :placeholder="t('stock.prixAchat')" class="court" />
          <input v-model="nf.delai" inputmode="numeric" :placeholder="t('stock.delai')" class="court" />
          <Bouton type="submit" variante="secondaire">{{ t('stock.ajouterFournisseur') }}</Bouton>
        </form>
      </section>

      <section class="carte large">
        <h2>{{ t('stock.mouvements') }}</h2>
        <table>
          <tbody>
            <tr v-for="m in mouvements" :key="m.id">
              <td>{{ formaterDate(m.created_at) }}</td><td>{{ t(`stock.types.${m.type}`) }}</td>
              <td class="num">{{ m.type === 'sortie' || m.type === 'reservation' ? '-' : m.type === 'correction' && m.quantite < 0 ? '' : '+' }}{{ m.quantite }}</td>
              <td><RouterLink v-if="m.reparation_id" :to="`/reparations/${m.reparation_id}`">{{ m.numero ?? t('commun.provisoire') }}</RouterLink> {{ m.note }}</td>
              <td>{{ m.qui }}</td>
            </tr>
          </tbody>
        </table>
        <p class="aide">{{ t('stock.mouvementsAide') }}</p>
      </section>
    </template>
  </div>
</template>

<style scoped>
.entete { display: flex; gap: 0.8rem; align-items: center; margin-bottom: 1rem; }
.entete h1 { margin: 0; margin-right: auto; }
.grille { display: grid; grid-template-columns: repeat(auto-fit, minmax(340px, 1fr)); gap: 1rem; }
.large { grid-column: 1 / -1; }
.carte { display: flex; flex-direction: column; gap: 0.7rem; }
h2 { margin: 0; font-size: 1.05rem; }
fieldset { border: 0; padding: 0; margin: 0; display: flex; flex-direction: column; gap: 0.7rem; }
.deux { display: grid; grid-template-columns: 1fr 1fr; gap: 0.7rem; }
.champ { display: flex; flex-direction: column; gap: 0.3rem; font-weight: 550; }
input, select, textarea { min-height: var(--tactile); padding: 0.4rem 0.7rem; border: 1px solid var(--bord); border-radius: var(--rayon); background: var(--surface); font: inherit; font-weight: 400; }
.case { display: flex; gap: 0.5rem; align-items: center; }
.case input { width: 22px; height: 22px; min-height: 0; }
.chiffres { display: grid; grid-template-columns: auto auto; gap: 0.3rem 1.5rem; margin: 0; justify-content: start; }
.chiffres dd { margin: 0; font-variant-numeric: tabular-nums; }
.mvt, .ajout { display: flex; flex-wrap: wrap; gap: 0.5rem; }
.court { width: 7rem; }
.liste { list-style: none; padding: 0; margin: 0; display: flex; flex-direction: column; gap: 0.3rem; }
.suppr { border: 0; background: none; color: var(--texte); cursor: pointer; min-width: 32px; min-height: 32px; vertical-align: middle; }
table { width: 100%; border-collapse: collapse; }
td { padding: 0.3rem 0.5rem; border-bottom: 1px solid var(--bord); }
.num { text-align: right; font-variant-numeric: tabular-nums; }
</style>
