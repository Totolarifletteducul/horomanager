<script setup lang="ts">
// Stock : pièces (recherche, calibre), à commander, commandes, inventaire.
import { useQuery } from '@powersync/vue'
import { Plus, ShoppingCart } from '@lucide/vue'
import { computed, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { creerCommande, validerInventaire } from '../actionsStock'
import Bouton from '../components/ui/Bouton.vue'
import TableauTriable from '../components/ui/TableauTriable.vue'
import { notifier } from '../composables/notifications'
import { formaterDate, formaterMontant } from '../format'
import { t } from '../i18n'
import { SQL_PIECES_STOCK, type LignePieceStock } from '../requetes'
import { role } from '../session'
import { aCommander, correctionInventaire, correspondCalibre, proposerCommandes, valeurStock } from '../stock'

const router = useRouter()
const route = useRoute()
type Onglet = 'pieces' | 'aCommander' | 'commandes' | 'inventaire'
const onglet = ref<Onglet>((route.query.onglet as Onglet) || 'pieces')
const peutModifier = computed(() => role.value !== 'comptoir')

const { data: pieces } = useQuery<LignePieceStock>(`${SQL_PIECES_STOCK} ORDER BY p.designation`)
const { data: fournisseurs } = useQuery<{ id: string; nom: string }>('SELECT id, nom FROM fournisseurs ORDER BY nom')
const { data: commandes } = useQuery<{ id: string; numero: string | null; statut: string; fournisseur: string; envoyee_le: string | null; created_at: string; nb: number }>(`
  SELECT c.id, c.numero, c.statut, f.nom AS fournisseur, c.envoyee_le, c.created_at,
         (SELECT COUNT(*) FROM commande_lignes l WHERE l.commande_id = c.id) AS nb
    FROM commandes_fournisseurs c JOIN fournisseurs f ON f.id = c.fournisseur_id ORDER BY c.created_at DESC`)

// ----- Pièces --------------------------------------------------------------
const texte = ref('')
const calibre = ref('')
const seulementACommander = ref(false)
const avecInactives = ref(false)
const lignes = computed(() => {
  const q = texte.value.trim().toLowerCase()
  return pieces.value
    .map((p) => ({ ...p, disponible: p.physique - p.reserve, a_commander: aCommander(p.physique - p.reserve, p.seuil_alerte, p.en_commande) }))
    .filter((p) => (avecInactives.value || p.actif) && correspondCalibre(p.calibres_compatibles, calibre.value)
      && (!seulementACommander.value || p.a_commander)
      && (!q || [p.designation, p.reference, p.marque, p.emplacement].some((v) => v?.toLowerCase().includes(q))))
})
const valeur = computed(() => valeurStock(pieces.value.filter((p) => p.actif)))
const colonnes = [
  { cle: 'designation', titre: t('pieces.designation') }, { cle: 'reference', titre: t('pieces.reference') },
  { cle: 'calibres_compatibles', titre: t('stock.calibres') }, { cle: 'emplacement', titre: t('stock.emplacement') },
  { cle: 'disponible', titre: t('stock.disponible'), alignement: 'droite' as const }, { cle: 'reserve', titre: t('stock.reserve'), alignement: 'droite' as const },
  { cle: 'en_commande', titre: t('stock.enCommande'), alignement: 'droite' as const }, { cle: 'seuil_alerte', titre: t('stock.seuil'), alignement: 'droite' as const },
]

// ----- À commander -----------------------------------------------------------
const propositions = computed(() => proposerCommandes(pieces.value.filter((p) => p.actif).map((p) => ({ ...p, disponible: p.physique - p.reserve }))))
const nomFournisseur = (id: string | null) => fournisseurs.value.find((f) => f.id === id)?.nom ?? t('stock.sansFournisseur')
async function commander(fournisseurId: string | null, lignesProp: ReturnType<typeof proposerCommandes>[number]['lignes']) {
  if (!fournisseurId) return notifier('erreur', t('stock.choisirFournisseurHabituel'))
  const id = await creerCommande(fournisseurId, lignesProp.map((l) => ({ piece_id: l.piece.id, quantite: l.quantite, prix_unitaire_centimes: l.piece.prix_achat_centimes })))
  router.push(`/commandes/${id}`)
}

// ----- Inventaire --------------------------------------------------------------
const comptes = ref<Record<string, string>>({})
const inventaireLignes = computed(() => lignes.value.map((p) => {
  const saisie = comptes.value[p.id]
  const compte = saisie === undefined || saisie.trim() === '' ? null : Number(saisie)
  return { ...p, compte, ecart: compte === null || Number.isNaN(compte) ? null : correctionInventaire(compte, p.physique) }
}))
const nbEcarts = computed(() => inventaireLignes.value.filter((l) => l.ecart).length)
async function validerComptes() {
  const n = await validerInventaire(inventaireLignes.value.filter((l) => l.ecart).map((l) => ({ pieceId: l.id, delta: l.ecart as number })),
    t('stock.noteInventaire', { date: formaterDate(new Date().toISOString()) }))
  comptes.value = {}
  notifier('succes', t('stock.inventaireValide', { n }))
}
</script>

<template>
  <div class="entete">
    <h1>{{ t('menu.stock') }}</h1>
    <p v-if="role === 'proprietaire'" class="valeur">{{ t('stock.valeur') }} : <strong>{{ formaterMontant(valeur) }}</strong></p>
    <Bouton v-if="peutModifier" @click="router.push('/stock/nouvelle')"><Plus :size="18" aria-hidden="true" />{{ t('stock.nouvellePiece') }}</Bouton>
  </div>
  <nav class="onglets" role="tablist">
    <button v-for="o in (['pieces', 'aCommander', 'commandes', 'inventaire'] as const)" :key="o" role="tab" :aria-selected="onglet === o" :class="{ actif: onglet === o }" @click="onglet = o">
      {{ t(`stock.onglets.${o}`) }}<span v-if="o === 'aCommander' && propositions.length" class="pastille">{{ propositions.reduce((s, g) => s + g.lignes.length, 0) }}</span>
    </button>
  </nav>

  <div v-if="onglet === 'pieces' || onglet === 'inventaire'" class="filtres">
    <input v-model="texte" type="search" :placeholder="t('stock.rechercher')" />
    <input v-model="calibre" type="search" :placeholder="t('stock.rechercherCalibre')" />
    <label v-if="onglet === 'pieces'" class="case"><input v-model="seulementACommander" type="checkbox" />{{ t('stock.seulementACommander') }}</label>
    <label class="case"><input v-model="avecInactives" type="checkbox" />{{ t('stock.avecInactives') }}</label>
  </div>

  <TableauTriable v-if="onglet === 'pieces'" :colonnes="colonnes" :lignes="lignes" @choisir="(p) => router.push(`/stock/${p.id}`)">
    <template #cellule-disponible="{ ligne }"><strong :class="{ alerte: ligne.a_commander }">{{ ligne.disponible }}</strong></template>
    <template #cellule-en_commande="{ ligne }">{{ ligne.en_commande || '' }}</template>
  </TableauTriable>

  <template v-else-if="onglet === 'aCommander'">
    <p v-if="!propositions.length" class="aide">{{ t('stock.rienACommander') }}</p>
    <section v-for="g in propositions" :key="g.fournisseur_id ?? 'aucun'" class="carte groupe">
      <header>
        <h2>{{ nomFournisseur(g.fournisseur_id) }}</h2>
        <Bouton v-if="peutModifier && g.fournisseur_id" @click="commander(g.fournisseur_id, g.lignes)"><ShoppingCart :size="16" aria-hidden="true" />{{ t('stock.creerCommande') }}</Bouton>
      </header>
      <p v-if="!g.fournisseur_id" class="aide">{{ t('stock.choisirFournisseurHabituel') }}</p>
      <table>
        <thead><tr><th>{{ t('pieces.designation') }}</th><th class="num">{{ t('stock.disponible') }}</th><th class="num">{{ t('stock.seuil') }}</th><th class="num">{{ t('stock.enCommande') }}</th><th class="num">{{ t('stock.aCommanderQte') }}</th></tr></thead>
        <tbody>
          <tr v-for="l in g.lignes" :key="l.piece.id">
            <td><RouterLink :to="`/stock/${l.piece.id}`">{{ l.piece.designation }}</RouterLink> <small>{{ l.piece.reference }}</small></td>
            <td class="num">{{ l.piece.disponible }}</td><td class="num">{{ l.piece.seuil_alerte }}</td><td class="num">{{ l.piece.en_commande || '' }}</td>
            <td class="num"><input v-model.number="l.quantite" type="number" min="1" class="qte" /></td>
          </tr>
        </tbody>
      </table>
    </section>
  </template>

  <template v-else-if="onglet === 'commandes'">
    <TableauTriable :colonnes="[{ cle: 'numero', titre: t('reparations.numero') }, { cle: 'fournisseur', titre: t('stock.fournisseur') }, { cle: 'statut', titre: t('reparations.statut') }, { cle: 'envoyee_le', titre: t('stock.envoyeeLe') }, { cle: 'nb', titre: t('stock.lignes'), alignement: 'droite' }]"
      :lignes="commandes" @choisir="(c) => router.push(`/commandes/${c.id}`)">
      <template #cellule-numero="{ ligne }">{{ ligne.numero ?? t('commun.provisoire') }}</template>
      <template #cellule-statut="{ ligne }">{{ t(`commandes.statuts.${ligne.statut}`) }}</template>
      <template #cellule-envoyee_le="{ ligne }">{{ formaterDate(ligne.envoyee_le) }}</template>
    </TableauTriable>
  </template>

  <template v-else>
    <p class="aide">{{ t('stock.inventaireAide') }}</p>
    <table class="inventaire">
      <thead><tr><th>{{ t('pieces.designation') }}</th><th>{{ t('stock.emplacement') }}</th><th class="num">{{ t('stock.physique') }}</th><th class="num">{{ t('stock.compte') }}</th><th class="num">{{ t('stock.ecart') }}</th></tr></thead>
      <tbody>
        <tr v-for="l in inventaireLignes" :key="l.id">
          <td>{{ l.designation }} <small>{{ l.reference }}</small></td><td>{{ l.emplacement }}</td><td class="num">{{ l.physique }}</td>
          <td class="num"><input v-model="comptes[l.id]" inputmode="numeric" class="qte" :disabled="!peutModifier" :aria-label="t('stock.compte')" /></td>
          <td class="num" :class="{ alerte: l.ecart }">{{ l.ecart === null ? '' : (l.ecart > 0 ? '+' : '') + l.ecart }}</td>
        </tr>
      </tbody>
    </table>
    <div class="pied"><Bouton v-if="peutModifier" :desactive="!nbEcarts" @click="validerComptes">{{ t('stock.validerInventaire', { n: nbEcarts }) }}</Bouton></div>
  </template>
</template>

<style scoped>
.entete { display: flex; align-items: center; gap: 1rem; flex-wrap: wrap; margin-bottom: 0.5rem; }
.entete h1 { margin: 0; margin-right: auto; }
.valeur { margin: 0; }
.onglets { display: flex; gap: 0.25rem; border-bottom: 1px solid var(--bord); margin-bottom: 1rem; overflow-x: auto; }
.onglets button { min-height: var(--tactile); padding: 0 1rem; border: 0; border-bottom: 3px solid transparent; background: none; color: var(--texte); cursor: pointer; white-space: nowrap; }
.onglets button.actif { border-bottom-color: var(--accent); font-weight: 650; }
.pastille { margin-left: 0.4rem; padding: 0 0.45rem; border-radius: 999px; background: var(--erreur, #c0392b); color: #fff; font-size: 0.8rem; }
.filtres { display: flex; gap: 0.6rem; flex-wrap: wrap; align-items: center; margin-bottom: 1rem; }
.filtres input[type='search'] { min-width: 14rem; }
input { min-height: var(--tactile); padding: 0.4rem 0.7rem; border: 1px solid var(--bord); border-radius: var(--rayon); background: var(--surface); }
.case { display: flex; gap: 0.5rem; align-items: center; }
.case input { width: 22px; height: 22px; min-height: 0; }
.alerte { color: var(--erreur, #c0392b); font-weight: 700; }
.groupe { margin-bottom: 1rem; display: flex; flex-direction: column; gap: 0.6rem; }
.groupe header { display: flex; justify-content: space-between; align-items: center; gap: 1rem; }
.groupe h2 { margin: 0; font-size: 1.1rem; }
table { width: 100%; border-collapse: collapse; }
th, td { padding: 0.35rem 0.5rem; border-bottom: 1px solid var(--bord); text-align: left; }
.num { text-align: right; }
.qte { width: 5.5rem; text-align: right; }
.pied { display: flex; justify-content: flex-end; padding: 1rem 0; position: sticky; bottom: 0; background: var(--fond); }
</style>
