<script setup lang="ts">
// =====================================================================
// Page de test de la synchronisation (étape A4).
// Protocole : docs/test-synchro.txt
// =====================================================================
// Outil réservé au propriétaire : créer des réparations de test, simuler une
// coupure, comparer deux postes. Protocole : docs/test-synchro.txt
import type { SyncStatus } from '@powersync/web'
import { computed, onMounted, onUnmounted, ref } from 'vue'
import Bouton from '../components/ui/Bouton.vue'
import { db, refus } from '../powersync/db'
import { basculerHorsLigne, enAttente, horsLigneSimule, session } from '../session'

const atelierId = computed(() => session.value?.atelier.id ?? '')

interface LigneReparation {
  id: string
  numero: string | null
  statut: string
  priorite: string
  demande_client: string | null
  diagnostic: string | null
  created_at: string | null
  marque: string | null
  modele: string | null
}

const CLE_POSTE = 'horo_nom_poste'

const reparations = ref<LigneReparation[]>([])
const statut = ref<SyncStatus>(db.currentStatus)
const reseauNavigateur = ref(navigator.onLine)
const nomPoste = ref(localStorage.getItem(CLE_POSTE) ?? '')
const autresAteliers = ref<number | null>(null)
const totalLignes = ref<number | null>(null)
const message = ref('')

const arret = new AbortController()

// ---------------------------------------------------------------------
// Indicateur en ligne / hors-ligne
// ---------------------------------------------------------------------
const etat = computed(() => {
  if (horsLigneSimule.value) return { classe: 'hors', texte: 'Hors-ligne (simulé)' }
  if (!reseauNavigateur.value) return { classe: 'hors', texte: 'Hors-ligne (pas de réseau)' }
  if (statut.value.connected) return { classe: 'ok', texte: 'En ligne — synchronisé en continu' }
  if (statut.value.connecting) return { classe: 'attente', texte: 'Connexion au serveur…' }
  return { classe: 'hors', texte: 'Serveur injoignable — nouvel essai automatique' }
})

const derniereSynchro = computed(() =>
  statut.value.lastSyncedAt ? statut.value.lastSyncedAt.toLocaleTimeString('fr-CH') : 'jamais',
)
const erreurSynchro = computed(() => {
  const flux = statut.value.dataFlowStatus
  return flux?.downloadError?.message ?? flux?.uploadError?.message ?? ''
})

function enregistrerPoste() {
  localStorage.setItem(CLE_POSTE, nomPoste.value.trim())
}

// ---------------------------------------------------------------------
// Actions de test
// ---------------------------------------------------------------------
async function ajouterReparation() {
  message.value = ''
  const montre = await db.getOptional<{ id: string; client_id: string }>(
    'SELECT id, client_id FROM montres WHERE client_id IS NOT NULL ORDER BY created_at LIMIT 1',
  )
  if (!montre) {
    message.value = 'Aucune montre dans la base locale : attendez la première synchronisation.'
    return
  }
  const maintenant = new Date()
  const poste = nomPoste.value.trim() || 'poste sans nom'
  await db.execute(
    `INSERT INTO reparations (id, atelier_id, montre_id, client_id, statut, priorite, demande_client,
                              date_reception, etat_reception, sous_garantie, created_at, updated_at)
     VALUES (uuid(), ?, ?, ?, 'recue', 'normale', ?, ?, '{}', 0, ?, ?)`,
    [
      atelierId.value,
      montre.id,
      montre.client_id,
      `Test synchro ${maintenant.toLocaleTimeString('fr-CH')} (${poste})`,
      maintenant.toISOString(),
      maintenant.toISOString(),
      maintenant.toISOString(),
    ],
  )
}

/** Modifie UN champ (le serveur ne reçoit que ce champ : utile pour le scénario S3). */
async function modifier(id: string, champ: 'demande_client' | 'diagnostic' | 'priorite', valeur: string) {
  await db.execute(`UPDATE reparations SET ${champ} = ?, updated_at = ? WHERE id = ?`, [
    valeur === '' ? null : valeur,
    new Date().toISOString(),
    id,
  ])
}

function valeurDe(evenement: Event): string {
  return (evenement.target as HTMLInputElement | HTMLSelectElement).value
}

async function verifierAtelier() {
  const tables = [
    'membres', 'clients', 'montres', 'prestations', 'reparations', 'reparation_statuts', 'temps_passes',
    'devis', 'devis_lignes', 'factures', 'facture_lignes', 'avoirs', 'avoir_lignes', 'paiements',
    'fournisseurs', 'pieces', 'mouvements_stock', 'commandes_fournisseurs', 'commande_lignes',
    'mesures_reglage', 'tests_etancheite', 'photos',
  ]
  const a = atelierId.value
  const autres = tables.map((t) => `SELECT count(*) AS n FROM ${t} WHERE atelier_id <> ?`).join(' UNION ALL ')
  const tous = tables.map((t) => `SELECT count(*) AS n FROM ${t}`).join(' UNION ALL ')
  const r1 = await db.get<{ n: number }>(
    `SELECT sum(n) AS n FROM (${autres} UNION ALL SELECT count(*) FROM ateliers WHERE id <> ?)`,
    [...tables.map(() => a), a],
  )
  const r2 = await db.get<{ n: number }>(`SELECT sum(n) AS n FROM (${tous} UNION ALL SELECT count(*) FROM ateliers)`)
  autresAteliers.value = r1.n ?? 0
  totalLignes.value = r2.n ?? 0
}

// ---------------------------------------------------------------------
// Démarrage
// ---------------------------------------------------------------------
const surReseau = () => (reseauNavigateur.value = navigator.onLine)

onMounted(() => {
  window.addEventListener('online', surReseau)
  window.addEventListener('offline', surReseau)

  const desabonner = db.registerListener({ statusChanged: (s) => (statut.value = s) })
  arret.signal.addEventListener('abort', desabonner)

  db.watch(
    `SELECT r.id, r.numero, r.statut, r.priorite, r.demande_client, r.diagnostic, r.created_at,
            m.marque, m.modele
       FROM reparations r LEFT JOIN montres m ON m.id = r.montre_id
      ORDER BY r.created_at DESC LIMIT 30`,
    [],
    { onResult: (res) => (reparations.value = (res.rows?._array ?? []) as LigneReparation[]) },
    { signal: arret.signal },
  )

})

onUnmounted(() => {
  arret.abort()
  window.removeEventListener('online', surReseau)
  window.removeEventListener('offline', surReseau)
})
</script>

<template>
  <div class="page">
    <h1>Test de synchronisation</h1>
    <p class="aide">Outil de vérification (étape A4). Protocole : docs/test-synchro.txt</p>

    <section class="indicateurs">
      <div class="indicateur" :class="etat.classe"><span class="pastille"></span>{{ etat.texte }}</div>
      <div class="indicateur" :class="enAttente > 0 ? 'attente' : 'ok'">
        Modifications en attente d'envoi : <strong>{{ enAttente }}</strong>
      </div>
      <div class="indicateur neutre">Dernière synchronisation : {{ derniereSynchro }}</div>
    </section>
    <p v-if="erreurSynchro && !horsLigneSimule" class="aide">Détail technique : {{ erreurSynchro }}</p>

    <section class="actions">
      <label class="poste">
        Nom de ce poste
        <input v-model="nomPoste" placeholder="ex. Poste A" @change="enregistrerPoste" />
      </label>
      <Bouton @click="ajouterReparation">Ajouter une réparation de test</Bouton>
      <Bouton :variante="horsLigneSimule ? 'principal' : 'danger'" @click="basculerHorsLigne">
        {{ horsLigneSimule ? 'Repasser en ligne' : 'Passer hors-ligne' }}
      </Bouton>
    </section>
    <p v-if="message" class="erreur">{{ message }}</p>

    <section v-if="refus.length" class="carte refus">
      <h2>Modifications refusées par le serveur</h2>
      <p class="aide">La version du serveur a été remise à la place.</p>
      <ul>
        <li v-for="(r, i) in refus" :key="i">
          <strong>{{ r.quand }}</strong> — {{ r.table }} ({{ r.op }}) : {{ r.message }}
        </li>
      </ul>
    </section>

    <section class="carte">
      <h2>Réparations ({{ reparations.length }} plus récentes)</h2>
      <table>
        <thead>
          <tr>
            <th>Numéro</th>
            <th>Montre</th>
            <th>Statut</th>
            <th>Priorité</th>
            <th>Demande du client</th>
            <th>Diagnostic</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="r in reparations" :key="r.id">
            <td>
              <span v-if="r.numero" class="numero">{{ r.numero }}</span>
              <span v-else class="provisoire">provisoire</span>
            </td>
            <td>{{ r.marque }} {{ r.modele }}</td>
            <td>{{ r.statut }}</td>
            <td>
              <select :value="r.priorite" @change="modifier(r.id, 'priorite', valeurDe($event))">
                <option value="normale">normale</option>
                <option value="urgente">urgente</option>
              </select>
            </td>
            <td>
              <input :value="r.demande_client ?? ''" @change="modifier(r.id, 'demande_client', valeurDe($event))" />
            </td>
            <td>
              <input :value="r.diagnostic ?? ''" @change="modifier(r.id, 'diagnostic', valeurDe($event))" />
            </td>
          </tr>
        </tbody>
      </table>
      <p class="aide">Une case modifiée est enregistrée quand on appuie sur Entrée ou qu'on clique ailleurs.</p>
    </section>

    <section class="carte">
      <h2>Contrôle d'isolement (scénario S5)</h2>
      <Bouton variante="secondaire" @click="verifierAtelier">Vérifier la base locale</Bouton>
      <p v-if="autresAteliers !== null">
        Lignes reçues au total : <strong>{{ totalLignes }}</strong> — dont lignes d'un autre atelier :
        <strong :class="autresAteliers === 0 ? 'texte-ok' : 'texte-erreur'">{{ autresAteliers }}</strong>
        {{ autresAteliers === 0 ? '✔ isolement respecté' : '✘ PROBLÈME' }}
      </p>
    </section>
  </div>
</template>

<style scoped>
.indicateurs { display: flex; flex-wrap: wrap; gap: 10px; margin-top: 1rem; }
.indicateur { display: flex; align-items: center; gap: 8px; padding: 9px 14px; border-radius: 8px; background: var(--surface); border: 2px solid var(--bord); }
.indicateur.ok { border-color: var(--succes); }
.indicateur.attente { border-color: var(--alerte); }
.indicateur.hors { border-color: var(--danger); }
.pastille { width: 10px; height: 10px; border-radius: 50%; background: var(--texte-doux); }
.ok .pastille { background: var(--succes); }
.attente .pastille { background: var(--alerte); }
.hors .pastille { background: var(--danger); }
.actions { display: flex; flex-wrap: wrap; align-items: flex-end; gap: 12px; margin: 20px 0 8px; }
.poste { display: flex; flex-direction: column; gap: 4px; width: 200px; }
.poste input, td input, td select { min-height: var(--tactile); padding: 0.4rem 0.6rem; border: 1px solid var(--bord); border-radius: var(--rayon); background: var(--surface); }
.carte { margin: 1rem 0; }
table { width: 100%; border-collapse: collapse; }
th { text-align: left; color: var(--texte-doux); font-weight: 600; padding: 6px; border-bottom: 2px solid var(--bord); }
td { padding: 5px 6px; border-bottom: 1px solid var(--bord); }
td input { width: 100%; }
.numero { font-weight: 600; }
.provisoire { background: #fff3cd; color: #7a5b00; padding: 2px 8px; border-radius: 10px; font-size: 0.9rem; }
.refus { border-color: var(--danger); }
.texte-ok { color: var(--succes); }
.texte-erreur { color: var(--danger); }
</style>
