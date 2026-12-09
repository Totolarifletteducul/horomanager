<script setup lang="ts">
// Pièces utilisées : réservées dans le stock tout de suite, sorties du stock
// par la base à la restitution. Une pièce non posée peut être libérée.
import { useQuery } from '@powersync/vue'
import { computed, ref } from 'vue'
import { libererPiece, reserverPiece } from '../../actionsReparation'
import { commanderPourReparation } from '../../actionsStock'
import { notifier } from '../../composables/notifications'
import { formaterMontant } from '../../format'
import { t } from '../../i18n'
import { role } from '../../session'
import Bouton from '../ui/Bouton.vue'
import SelecteurRecherche from '../ui/SelecteurRecherche.vue'

const props = defineProps<{ reparationId: string; terminee: boolean }>()
const params = computed(() => [props.reparationId])

const { data: utilisees } = useQuery<{ piece_id: string; designation: string; reference: string | null; reservees: number; sorties: number; prix_vente_centimes: number | null }>(
  `SELECT ms.piece_id, p.designation, p.reference, p.prix_vente_centimes,
          SUM(CASE ms.type WHEN 'reservation' THEN ms.quantite WHEN 'liberation' THEN -ms.quantite ELSE 0 END) AS reservees,
          SUM(CASE ms.type WHEN 'sortie' THEN ms.quantite ELSE 0 END) AS sorties
     FROM mouvements_stock ms JOIN pieces p ON p.id = ms.piece_id
    WHERE ms.reparation_id = ? GROUP BY ms.piece_id HAVING reservees > 0 OR sorties > 0`, params)

const { data: catalogue } = useQuery<{ id: string; designation: string; reference: string | null; disponible: number }>(
  `SELECT p.id, p.designation, p.reference,
          COALESCE(SUM(CASE m.type WHEN 'entree' THEN m.quantite WHEN 'sortie' THEN -m.quantite WHEN 'correction' THEN m.quantite
                                   WHEN 'reservation' THEN -m.quantite WHEN 'liberation' THEN m.quantite ELSE 0 END), 0) AS disponible
     FROM pieces p LEFT JOIN mouvements_stock m ON m.piece_id = p.id
    WHERE p.actif = 1 GROUP BY p.id ORDER BY p.designation`)
const options = computed(() => catalogue.value.map((p) => ({
  valeur: p.id, libelle: p.designation, detail: [p.reference, t('pieces.disponible', { n: p.disponible })].filter(Boolean).join(' · '),
})))

const choix = ref<string | null>(null)
const quantite = ref(1)
const peutModifier = computed(() => role.value !== 'comptoir' && !props.terminee)

const { data: enCommande } = useQuery<{ id: string; designation: string; quantite_commandee: number; quantite_recue: number; commande_id: string; numero: string | null; statut: string }>(
  `SELECT l.id, p.designation, l.quantite_commandee, l.quantite_recue, c.id AS commande_id, c.numero, c.statut
     FROM commande_lignes l JOIN pieces p ON p.id = l.piece_id JOIN commandes_fournisseurs c ON c.id = l.commande_id
    WHERE l.reparation_id = ? AND c.statut <> 'annulee' ORDER BY l.created_at`, params)

/** Pas en stock : on commande pour cette réparation (réservée automatiquement à la réception). */
async function commander() {
  if (!choix.value || quantite.value < 1) return
  const commande = await commanderPourReparation(props.reparationId, choix.value, quantite.value)
  if (!commande) return notifier('erreur', t('stock.choisirFournisseurHabituel'))
  notifier('succes', t('pieces.commandee'))
  choix.value = null
  quantite.value = 1
}

async function reserver() {
  if (!choix.value || quantite.value < 1) return
  const dispo = catalogue.value.find((p) => p.id === choix.value)?.disponible ?? 0
  await reserverPiece(props.reparationId, choix.value, quantite.value)
  if (dispo < quantite.value) notifier('info', t('pieces.stockInsuffisant'))
  choix.value = null
  quantite.value = 1
}
</script>

<template>
  <div class="pieces">
    <table v-if="utilisees.length">
      <thead><tr><th>{{ t('pieces.designation') }}</th><th>{{ t('pieces.reference') }}</th><th>{{ t('pieces.quantite') }}</th><th>{{ t('pieces.prix') }}</th><th></th></tr></thead>
      <tr v-for="p in utilisees" :key="p.piece_id">
        <td>{{ p.designation }}</td>
        <td>{{ p.reference }}</td>
        <td>{{ p.sorties > 0 ? t('pieces.posees', { n: p.sorties }) : t('pieces.reservees', { n: p.reservees }) }}</td>
        <td>{{ formaterMontant(p.prix_vente_centimes) }}</td>
        <td><Bouton v-if="peutModifier && p.reservees > 0" variante="discret" @click="libererPiece(reparationId, p.piece_id, 1)">{{ t('pieces.liberer') }}</Bouton></td>
      </tr>
    </table>
    <p v-else class="aide">{{ t('pieces.aucune') }}</p>
    <div v-if="peutModifier" class="ajout">
      <SelecteurRecherche v-model="choix" :libelle="t('pieces.ajouter')" :options="options" class="choix" />
      <label class="qte">{{ t('pieces.quantite') }}<input v-model.number="quantite" type="number" min="1" /></label>
      <Bouton :desactive="!choix" @click="reserver">{{ t('pieces.reserver') }}</Bouton>
      <Bouton variante="secondaire" :desactive="!choix" @click="commander">{{ t('pieces.commander') }}</Bouton>
    </div>
    <div v-if="enCommande.length" class="en-commande">
      <h4>{{ t('pieces.enCommande') }}</h4>
      <ul>
        <li v-for="l in enCommande" :key="l.id">
          {{ l.designation }} × {{ l.quantite_commandee }} —
          <RouterLink :to="`/commandes/${l.commande_id}`">{{ t('documents.commande') }} {{ l.numero ?? t('commun.provisoire') }}</RouterLink>
          ({{ t(`commandes.statuts.${l.statut}`) }}<template v-if="l.quantite_recue">, {{ t('commandes.recu') }} {{ l.quantite_recue }}</template>)
        </li>
      </ul>
    </div>
    <p class="aide">{{ t('pieces.explication') }}</p>
  </div>
</template>

<style scoped>
.pieces { display: flex; flex-direction: column; gap: 1rem; }
table { width: 100%; border-collapse: collapse; }
th { text-align: left; color: var(--texte-doux); font-weight: 600; padding: 0.5rem; border-bottom: 2px solid var(--bord); }
td { padding: 0.5rem; border-bottom: 1px solid var(--bord); }
.ajout { display: flex; gap: 0.6rem; align-items: flex-end; flex-wrap: wrap; }
.choix { flex: 1; min-width: 14rem; }
.qte { display: flex; flex-direction: column; gap: 0.3rem; font-weight: 550; }
.qte input { width: 6rem; min-height: var(--tactile); padding: 0.4rem 0.7rem; border: 1px solid var(--bord); border-radius: var(--rayon); background: var(--surface); }
.en-commande h4 { margin: 0.6rem 0 0.2rem; }
.en-commande ul { margin: 0; padding-left: 1.2rem; }
</style>
