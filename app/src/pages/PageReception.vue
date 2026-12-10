<script setup lang="ts">
// Réception au comptoir, sur une seule page (objectif : moins de 2 minutes).
// Après enregistrement : bon de dépôt et étiquette QR prêts à imprimer.
import { useQuery } from '@powersync/vue'
import { Plus, ShieldCheck } from '@lucide/vue'
import { computed, reactive, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import ChoixClient from '../components/clients/ChoixClient.vue'
import FormulaireMontre from '../components/montres/FormulaireMontre.vue'
import Bouton from '../components/ui/Bouton.vue'
import { notifier } from '../composables/notifications'
import { formaterMontant, lireMontant } from '../format'
import { t } from '../i18n'
import { db } from '../powersync/db'
import { enregistrerPaiement, MODES_PAIEMENT, type ModePaiement } from '../actionsFacturation'
import { infosClientDefaut } from '../mesures'
import { ETAT_VIDE, proposerDatePromise, type EtatReception } from '../reparations'
import { role, session } from '../session'

const route = useRoute()
const router = useRouter()

const clientId = ref<string | null>(null)
const montreId = ref<string | null>(null)
const demande = ref('')
const prestationId = ref<string | null>(null)
const datePromise = ref(proposerDatePromise(new Date()))
const prix = ref('')
const urgente = ref(false)
const acompte = ref('')
const modeAcompte = ref<ModePaiement>('carte')
const horlogerId = ref<string | null>(null)
const etat = reactive<EtatReception>({ ...ETAT_VIDE })
const nouvelleMontre = ref(false)
const tente = ref(false)
const enCours = ref(false)

// Retour sous garantie : /reparations/nouvelle?origine=<id de la réparation d'origine>
const origineId = computed(() => (typeof route.query.origine === 'string' ? route.query.origine : null))
const { data: origines } = useQuery<{ id: string; numero: string | null; client_id: string; montre_id: string; fin_garantie: string | null }>(
  'SELECT id, numero, client_id, montre_id, fin_garantie FROM reparations WHERE id = ?', computed(() => [origineId.value ?? '']))
const origine = computed(() => origines.value[0] ?? null)
watch(origine, (o) => {
  if (!o) return
  clientId.value = o.client_id
  montreId.value = o.montre_id
  prix.value = '0'
})

const { data: montres } = useQuery<{ id: string; marque: string; modele: string | null; numero_serie: string | null }>(
  'SELECT id, marque, modele, numero_serie FROM montres WHERE client_id = ? ORDER BY created_at DESC', computed(() => [clientId.value ?? '']))
watch(montres, (liste) => {
  if (liste.length === 1 && !montreId.value) montreId.value = liste[0].id
  if (montreId.value && !liste.some((m) => m.id === montreId.value) && !origine.value) montreId.value = null
})
watch(clientId, () => { if (!origine.value) montreId.value = null })

const { data: prestations } = useQuery<{ id: string; libelle: string; prix_centimes: number; temps_minutes: number | null }>(
  'SELECT id, libelle, prix_centimes, temps_minutes FROM prestations WHERE actif = 1 ORDER BY libelle')
watch(prestationId, (id) => {
  const p = prestations.value.find((x) => x.id === id)
  if (!p) return
  datePromise.value = proposerDatePromise(new Date(), p.temps_minutes)
  if (!origine.value) prix.value = (p.prix_centimes / 100).toFixed(2)
  if (!demande.value.trim()) demande.value = p.libelle
})

// Infos données au client : cochées d'office selon le réglage de l'atelier (Paramètres).
const { data: reglageAtelier } = useQuery<{ infos_client_defaut: string | null }>('SELECT infos_client_defaut FROM ateliers LIMIT 1')
const { data: horlogers } = useQuery<{ id: string; nom_affiche: string }>(
  "SELECT id, nom_affiche FROM membres WHERE actif = 1 AND role IN ('horloger', 'proprietaire') ORDER BY nom_affiche")

const erreurs = computed(() => ({
  client: tente.value && !clientId.value ? t('reception.erreurClient') : '',
  montre: tente.value && !montreId.value ? t('reception.erreurMontre') : '',
  prix: prix.value.trim() && lireMontant(prix.value) === null ? t('reception.erreurPrix') : '',
  acompte: acompte.value.trim() && !lireMontant(acompte.value) ? t('reception.erreurPrix') : '',
}))

const CASES: (keyof EtatReception)[] = ['rayures_boite', 'rayures_verre', 'bracelet_abime', 'couronne_abimee', 'fonctionne', 'etancheite_annoncee', 'ecrin', 'papiers']

async function enregistrer() {
  tente.value = true
  if (!clientId.value || !montreId.value || erreurs.value.prix || erreurs.value.acompte) return
  enCours.value = true
  try {
    const { id, jeton } = await db.get<{ id: string; jeton: string }>('SELECT uuid() AS id, uuid() AS jeton')
    const maintenant = new Date().toISOString()
    const infos = infosClientDefaut(reglageAtelier.value?.[0]?.infos_client_defaut)
    await db.execute(
      `INSERT INTO reparations (id, atelier_id, montre_id, client_id, statut, priorite, horloger_id, date_reception,
         date_promise, demande_client, etat_reception, prix_estime_centimes, reparation_origine_id, sous_garantie,
         public_token, client_voit_mesures, client_voit_etancheite, client_voit_reserve, created_at, updated_at)
       VALUES (?, ?, ?, ?, 'recue', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [id, session.value?.atelier.id ?? null, montreId.value, clientId.value, urgente.value ? 'urgente' : 'normale',
       horlogerId.value, maintenant, datePromise.value || null, demande.value.trim() || null, JSON.stringify(etat),
       lireMontant(prix.value), origine.value?.id ?? null, origine.value ? 1 : 0, jeton,
       infos.mesures ? 1 : 0, infos.etancheite ? 1 : 0, infos.reserve ? 1 : 0, maintenant, maintenant],
    )
    const montantAcompte = acompte.value.trim() ? lireMontant(acompte.value) : null
    if (montantAcompte) await enregistrerPaiement({ factureId: null, reparationId: id, mode: modeAcompte.value, montantCentimes: montantAcompte, note: t('paiements.acompte') })
    notifier('succes', t('reception.enregistree'))
    router.push(`/reparations/${id}/bon`)
  } finally {
    enCours.value = false
  }
}
</script>

<template>
  <h1>{{ t('reception.titre') }}</h1>
  <div v-if="origine" class="bandeau-garantie">
    <ShieldCheck :size="22" aria-hidden="true" />
    {{ t('reception.retourGarantie', { numero: origine.numero ?? t('commun.provisoire') }) }}
  </div>
  <form class="page" @submit.prevent="enregistrer">
    <section class="carte">
      <h2>1. {{ t('clients.client') }}</h2>
      <ChoixClient v-model="clientId" />
      <p v-if="erreurs.client" class="erreur">{{ erreurs.client }}</p>
    </section>

    <section class="carte">
      <h2>2. {{ t('montres.montre') }}</h2>
      <p v-if="!clientId" class="aide">{{ t('reception.choisirClientDabord') }}</p>
      <template v-else>
        <div class="montres">
          <label v-for="m in montres" :key="m.id" class="montre" :class="{ choisie: montreId === m.id }">
            <input v-model="montreId" type="radio" :value="m.id" />
            <span><strong>{{ m.marque }} {{ m.modele }}</strong><small v-if="m.numero_serie"> · {{ m.numero_serie }}</small></span>
          </label>
          <Bouton variante="secondaire" @click="nouvelleMontre = true"><Plus :size="18" aria-hidden="true" />{{ t('montres.nouvelle') }}</Bouton>
        </div>
        <p v-if="erreurs.montre" class="erreur">{{ erreurs.montre }}</p>
      </template>
    </section>

    <section class="carte">
      <h2>3. {{ t('reception.demande') }}</h2>
      <label class="champ">{{ t('reception.prestation') }}
        <select v-model="prestationId">
          <option :value="null">—</option>
          <option v-for="p in prestations" :key="p.id" :value="p.id">{{ p.libelle }} ({{ formaterMontant(p.prix_centimes) }})</option>
        </select>
      </label>
      <p v-if="!prestations.length" class="aide">
        {{ t('reception.aucunePrestation') }}
        <RouterLink v-if="role === 'proprietaire'" to="/parametres">{{ t('menu.parametres') }}</RouterLink>
      </p>
      <label class="champ">{{ t('reparations.demande') }}<textarea v-model="demande" rows="3" :placeholder="t('reception.demandeAide')"></textarea></label>
    </section>

    <section class="carte">
      <h2>4. {{ t('reception.etat') }}</h2>
      <div class="cases">
        <label v-for="c in CASES" :key="c" class="case"><input v-model="etat[c]" type="checkbox" />{{ t(`etat.${c}`) }}</label>
        <label class="case maillons">{{ t('etat.maillons') }}<input v-model.number="etat.maillons" type="number" min="0" max="20" /></label>
      </div>
      <label class="champ">{{ t('etat.remarques') }}<input v-model="etat.remarques" /></label>
      <p class="aide">{{ t('reception.photosPlusTard') }}</p>
    </section>

    <section class="carte">
      <h2>5. {{ t('reception.delaiPrix') }}</h2>
      <div class="ligne">
        <label class="champ">{{ t('reception.datePromise') }}<input v-model="datePromise" type="date" /></label>
        <label class="champ">{{ t('reception.prixEstime') }}<input v-model="prix" inputmode="decimal" placeholder="0.00" /></label>
        <label class="champ">{{ t('reception.horloger') }}
          <select v-model="horlogerId"><option :value="null">—</option><option v-for="h in horlogers" :key="h.id" :value="h.id">{{ h.nom_affiche }}</option></select>
        </label>
      </div>
      <p v-if="erreurs.prix" class="erreur">{{ erreurs.prix }}</p>
      <label class="case"><input v-model="urgente" type="checkbox" />{{ t('reception.urgente') }}</label>
      <div class="ligne">
        <label class="champ">{{ t('reception.acompte') }}<input v-model="acompte" inputmode="decimal" placeholder="0.00" /></label>
        <label v-if="acompte.trim()" class="champ">{{ t('paiements.mode') }}
          <select v-model="modeAcompte"><option v-for="m in MODES_PAIEMENT" :key="m" :value="m">{{ t(`paiements.modes.${m}`) }}</option></select>
        </label>
      </div>
      <p v-if="erreurs.acompte" class="erreur">{{ erreurs.acompte }}</p>
    </section>

    <div class="actions">
      <Bouton variante="secondaire" @click="router.back()">{{ t('commun.annuler') }}</Bouton>
      <Bouton type="submit" :desactive="enCours">{{ t('reception.enregistrerImprimer') }}</Bouton>
    </div>
  </form>
  <FormulaireMontre v-model:ouverte="nouvelleMontre" :client-id="clientId" @enregistre="(id) => (montreId = id)" @ouvrir-existante="(id) => (montreId = id)" />
</template>

<style scoped>
.page { display: flex; flex-direction: column; gap: 1rem; max-width: 900px; }
.carte { display: flex; flex-direction: column; gap: 0.75rem; }
h2 { margin: 0; }
.bandeau-garantie { display: flex; gap: 0.6rem; align-items: center; padding: 0.7rem 1rem; margin-bottom: 1rem; border: 2px solid var(--succes); border-radius: var(--rayon); }
.montres { display: flex; flex-wrap: wrap; gap: 0.6rem; }
.montre { display: flex; align-items: center; gap: 0.6rem; min-height: var(--tactile); padding: 0.4rem 0.9rem; border: 2px solid var(--bord); border-radius: var(--rayon); cursor: pointer; }
.montre.choisie { border-color: var(--accent); background: var(--accent-doux); }
.montre input { width: 20px; height: 20px; }
.champ { display: flex; flex-direction: column; gap: 0.3rem; font-weight: 550; }
select, textarea, input:not([type='checkbox']):not([type='radio']) {
  min-height: var(--tactile); padding: 0.45rem 0.7rem; border: 1px solid var(--bord); border-radius: var(--rayon); background: var(--surface); font-weight: 400;
}
.cases { display: grid; grid-template-columns: repeat(auto-fill, minmax(230px, 1fr)); gap: 0.2rem 1rem; }
.case { display: flex; align-items: center; gap: 0.6rem; min-height: var(--tactile); }
.case input[type='checkbox'] { width: 24px; height: 24px; flex: none; }
.maillons input { width: 5rem; }
.ligne { display: grid; grid-template-columns: repeat(3, 1fr); gap: 0.9rem; }
@media (max-width: 700px) { .ligne { grid-template-columns: 1fr; } }
.actions { display: flex; justify-content: flex-end; gap: 0.6rem; position: sticky; bottom: 0; padding: 0.75rem 0; background: var(--fond); }
</style>
