<script setup lang="ts">
// Dossier de réparation : onglets résumé, diagnostic, devis, travaux et temps,
// pièces, mesures, photos, historique.
import { useQuery } from '@powersync/vue'
import { ArrowLeft, Printer, RefreshCw, RotateCcw, ShieldCheck } from '@lucide/vue'
import { computed, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import BadgesAlertes from '../components/reparations/BadgesAlertes.vue'
import OngletFacturation from '../components/facturation/OngletFacturation.vue'
import OngletMesures from '../components/mesures/OngletMesures.vue'
import OngletPhotos from '../components/photos/OngletPhotos.vue'
import Chronometre from '../components/reparations/Chronometre.vue'
import ModaleRetablir from '../components/reparations/ModaleRetablir.vue'
import ModaleStatut from '../components/reparations/ModaleStatut.vue'
import PiecesReparation from '../components/reparations/PiecesReparation.vue'
import BadgeStatut from '../components/ui/BadgeStatut.vue'
import Bouton from '../components/ui/Bouton.vue'
import { notifier } from '../composables/notifications'
import { urlPortail } from '../config'
import { modifier } from '../donnees'
import { db } from '../powersync/db'
import { formaterDate, formaterMontant, lireMontant } from '../format'
import { t } from '../i18n'
import { alertes, controleValide, etatPoint, lireEtat, POINTS_CONTROLE, STATUTS_TERMINES, type EtatReception } from '../reparations'
import { SQL_REPARATIONS, type LigneReparation } from '../requetes'
import { role } from '../session'
import { libelleStatut, type Statut } from '../statuts'

const props = defineProps<{ id: string }>()
const router = useRouter()
const params = computed(() => [props.id])

type Dossier = LigneReparation & {
  diagnostic: string | null; etat_reception: string | null; controle_qualite: string | null
  reparation_origine_id: string | null; fin_garantie: string | null; date_rendue: string | null
  client_id: string; montre_id: string; telephone: string | null; profil_tolerance: string | null
  nb_relances: number | null; relance_envoyee_le: string | null
}
const { data: lignes, isLoading } = useQuery<Dossier>(
  `SELECT x.*, r.diagnostic, r.etat_reception, r.controle_qualite, r.reparation_origine_id, r.fin_garantie,
          r.date_rendue, r.client_id, r.montre_id, r.profil_tolerance, r.nb_relances, r.relance_envoyee_le, c.telephone
     FROM (${SQL_REPARATIONS}) x JOIN reparations r ON r.id = x.id LEFT JOIN clients c ON c.id = r.client_id
    WHERE x.id = ?`, params)
const r = computed(() => lignes.value[0] ?? null)
const etat = computed<EtatReception>(() => lireEtat(r.value?.etat_reception))
const terminee = computed(() => !!r.value && STATUTS_TERMINES.includes(r.value.statut as Statut))
const listeAlertes = computed(() => (r.value ? alertes(r.value, new Date()) : []))
const controle = computed(() => {
  try { return r.value?.controle_qualite ? JSON.parse(r.value.controle_qualite) : null } catch { return null }
})

const { data: historique } = useQuery<{ id: string; ancien_statut: string | null; nouveau_statut: string; commentaire: string | null; created_at: string; qui: string | null }>(
  `SELECT s.id, s.ancien_statut, s.nouveau_statut, s.commentaire, s.created_at, m.nom_affiche AS qui
     FROM reparation_statuts s LEFT JOIN membres m ON m.id = s.membre_id
    WHERE s.reparation_id = ? ORDER BY s.created_at DESC`, params)
const { data: origine } = useQuery<{ id: string; numero: string | null }>(
  'SELECT id, numero FROM reparations WHERE id = ?', computed(() => [r.value?.reparation_origine_id ?? '']))
const { data: retours } = useQuery<{ id: string; numero: string | null; statut: string }>(
  'SELECT id, numero, statut FROM reparations WHERE reparation_origine_id = ? ORDER BY date_reception', params)

const ONGLETS = ['resume', 'diagnostic', 'devis', 'travaux', 'pieces', 'mesures', 'photos', 'historique'] as const
type Onglet = (typeof ONGLETS)[number]
const onglet = ref<Onglet>('resume')
const modaleStatut = ref(false)
// Rétablir une réparation annulée : propriétaire seulement ; statut d'avant l'annulation
const modaleRetablir = ref(false)
const statutAvantAnnulation = computed(() => {
  // historique trié du plus récent au plus ancien : la dernière annulation est la première trouvée
  const h = (historique.value ?? []).find((x) => x.nouveau_statut === 'annulee')
  return h?.ancien_statut ?? null
})

// ----- Édition (diagnostic, date promise, prix, horloger) ------------------
const peutModifier = computed(() => role.value !== 'comptoir' && !terminee.value)
const brouillon = ref({ diagnostic: '', date_promise: '', prix: '', horloger_id: '' as string | null })
watch(r, (v) => {
  if (!v) return
  brouillon.value = {
    diagnostic: v.diagnostic ?? '', date_promise: v.date_promise?.slice(0, 10) ?? '',
    prix: v.prix_estime_centimes === null ? '' : (v.prix_estime_centimes / 100).toFixed(2), horloger_id: v.horloger_id,
  }
}, { immediate: true })
const { data: horlogers } = useQuery<{ id: string; nom_affiche: string }>(
  "SELECT id, nom_affiche FROM membres WHERE actif = 1 AND role IN ('horloger', 'proprietaire') ORDER BY nom_affiche")

async function enregistrer() {
  const v = r.value
  if (!v) return
  const prix = brouillon.value.prix.trim() ? lireMontant(brouillon.value.prix) : null
  if (brouillon.value.prix.trim() && prix === null) return notifier('erreur', t('reception.erreurPrix'))
  const n = await modifier('reparations', v.id,
    { diagnostic: v.diagnostic, date_promise: v.date_promise, prix_estime_centimes: v.prix_estime_centimes, horloger_id: v.horloger_id },
    { diagnostic: brouillon.value.diagnostic.trim() || null, date_promise: brouillon.value.date_promise || null,
      prix_estime_centimes: prix, horloger_id: brouillon.value.horloger_id || null })
  notifier('succes', n ? t('reparations.enregistre') : t('reparations.rienAModifier'))
}

// ----- Lien de suivi en ligne (QR du bon de dépôt) ---------------------------------
const lienSuivi = computed(() => (r.value?.public_token ? urlPortail(r.value.public_token) : null))
const confirmerNouveauLien = ref(false)
async function copierLien() {
  if (!lienSuivi.value) return
  try { await navigator.clipboard.writeText(lienSuivi.value); notifier('succes', t('portail.lienCopie')) } catch { notifier('erreur', lienSuivi.value) }
}
async function nouveauLien() {
  const v = r.value
  if (!v) return
  const { id } = await db.get<{ id: string }>('SELECT uuid() AS id')
  await db.execute('UPDATE reparations SET public_token = ?, updated_at = ? WHERE id = ?', [id, new Date().toISOString(), v.id])
  confirmerNouveauLien.value = false
  notifier('succes', t('portail.lienRegenere'))
}

const CASES: (keyof EtatReception)[] = ['rayures_boite', 'rayures_verre', 'bracelet_abime', 'couronne_abimee', 'fonctionne', 'etancheite_annoncee', 'ecrin', 'papiers']
</script>

<template>
  <p v-if="isLoading" class="aide">{{ t('commun.chargement') }}</p>
  <p v-else-if="!r">{{ t('reparations.introuvable') }}</p>
  <template v-else>
    <div class="entete">
      <Bouton variante="discret" :aria-label="t('commun.retour')" @click="router.push('/reparations')"><ArrowLeft :size="20" aria-hidden="true" /></Bouton>
      <div class="titre">
        <h1>{{ r.numero ?? t('commun.provisoire') }} <BadgeStatut :statut="r.statut" /></h1>
        <p>{{ r.marque }} {{ r.modele }}<template v-if="r.numero_serie"> · {{ r.numero_serie }}</template> —
          <RouterLink :to="`/clients/${r.client_id}`">{{ r.client }}</RouterLink></p>
        <BadgesAlertes :alertes="listeAlertes" />
      </div>
      <div class="actions">
        <Bouton variante="secondaire" @click="router.push(`/reparations/${r.id}/bon`)"><Printer :size="18" aria-hidden="true" />{{ t('impression.imprimer') }}</Bouton>
        <Bouton v-if="['prete', 'rendue'].includes(r.statut)" variante="secondaire" @click="router.push({ path: `/reparations/${r.id}/bon`, query: { quoi: 'restitution' } })"><Printer :size="18" aria-hidden="true" />{{ t('impression.restitution') }}</Bouton>
        <Bouton v-if="role !== 'comptoir' || r.statut === 'prete'" :desactive="r.statut === 'annulee'" @click="modaleStatut = true">
          <RefreshCw :size="18" aria-hidden="true" />{{ t('reparations.changerStatut') }}
        </Bouton>
        <Bouton v-if="r.statut === 'annulee' && role === 'proprietaire'" variante="secondaire" @click="modaleRetablir = true">
          <RotateCcw :size="18" aria-hidden="true" />{{ t('reparations.retablir.bouton') }}
        </Bouton>
      </div>
    </div>

    <div v-if="r.sous_garantie && origine[0]" class="bandeau-garantie">
      <ShieldCheck :size="20" aria-hidden="true" />
      {{ t('reparations.estRetourGarantie') }} <RouterLink :to="`/reparations/${origine[0].id}`">{{ origine[0].numero ?? t('commun.provisoire') }}</RouterLink>
    </div>

    <nav class="onglets" role="tablist">
      <button v-for="o in ONGLETS" :key="o" role="tab" :aria-selected="onglet === o" :class="{ actif: onglet === o }" @click="onglet = o">{{ t(`reparations.onglets.${o}`) }}</button>
    </nav>

    <section v-if="onglet === 'resume'" class="grille">
      <div class="carte">
        <h2>{{ t('reparations.suivi') }}</h2>
        <dl>
          <dt>{{ t('reparations.recueLe') }}</dt><dd>{{ formaterDate(r.date_reception) }}</dd>
          <dt>{{ t('reception.datePromise') }}</dt>
          <dd><input v-if="peutModifier" v-model="brouillon.date_promise" type="date" /><template v-else>{{ formaterDate(r.date_promise) || '—' }}</template></dd>
          <dt>{{ t('reception.prixEstime') }}</dt>
          <dd><input v-if="peutModifier" v-model="brouillon.prix" inputmode="decimal" /><template v-else>{{ r.prix_estime_centimes === null ? '—' : formaterMontant(r.prix_estime_centimes) }}</template></dd>
          <dt>{{ t('reception.horloger') }}</dt>
          <dd>
            <select v-if="peutModifier" v-model="brouillon.horloger_id"><option :value="null">—</option><option v-for="h in horlogers" :key="h.id" :value="h.id">{{ h.nom_affiche }}</option></select>
            <template v-else>{{ r.horloger ?? '—' }}</template>
          </dd>
          <dt v-if="r.date_rendue">{{ t('reparations.rendueLe') }}</dt><dd v-if="r.date_rendue">{{ formaterDate(r.date_rendue) }}</dd>
          <dt v-if="r.fin_garantie">{{ t('reparations.finGarantie') }}</dt><dd v-if="r.fin_garantie">{{ formaterDate(r.fin_garantie) }}</dd>
          <dt>{{ t('clients.telephone') }}</dt><dd>{{ r.telephone ?? '—' }}</dd>
          <template v-if="r.nb_relances"><dt>{{ t('portail.relances') }}</dt><dd>{{ t('portail.relancesDetail', { n: r.nb_relances, date: formaterDate(r.relance_envoyee_le) }) }}</dd></template>
        </dl>
        <div v-if="lienSuivi" class="suivi-en-ligne">
          <strong>{{ t('portail.lienSuivi') }}</strong>
          <div class="boutons-suivi">
            <a :href="lienSuivi" target="_blank" rel="noopener">{{ t('portail.ouvrir') }}</a>
            <Bouton variante="discret" @click="copierLien">{{ t('portail.copier') }}</Bouton>
            <Bouton v-if="!confirmerNouveauLien" variante="discret" @click="confirmerNouveauLien = true">{{ t('portail.nouveauLien') }}</Bouton>
            <template v-else>
              <span class="aide">{{ t('portail.nouveauLienAide') }}</span>
              <Bouton variante="danger" @click="nouveauLien">{{ t('portail.confirmerNouveauLien') }}</Bouton>
            </template>
          </div>
        </div>
        <Bouton v-if="peutModifier" @click="enregistrer">{{ t('commun.enregistrer') }}</Bouton>
      </div>
      <div class="carte">
        <h2>{{ t('reparations.demande') }}</h2>
        <p class="texte">{{ r.demande_client || '—' }}</p>
        <h2>{{ t('reception.etat') }}</h2>
        <ul class="etat">
          <li v-for="c in CASES" :key="c" :class="{ oui: etat[c] }">{{ etat[c] ? '✔' : '—' }} {{ t(`etat.${c}`) }}</li>
          <li v-if="etat.maillons">{{ t('etat.maillons') }} : {{ etat.maillons }}</li>
        </ul>
        <p v-if="etat.remarques" class="texte">{{ etat.remarques }}</p>
      </div>
      <div class="carte">
        <h2>{{ t('controle.titre') }}</h2>
        <p v-if="!controle">{{ t('controle.pasEncore') }}</p>
        <template v-else>
          <p :class="controleValide(r.controle_qualite) ? 'ok' : 'erreur'">{{ controleValide(r.controle_qualite) ? t('controle.valide') : t('controle.incomplet') }}</p>
          <ul class="etat"><li v-for="p in POINTS_CONTROLE.filter((x) => x in controle)" :key="p" :class="{ oui: etatPoint(controle, p) !== null }">
            {{ etatPoint(controle, p) === 'ok' ? '✔' : etatPoint(controle, p) === 'na' ? '—' : '✘' }} {{ t(`controle.${p}`) }}<template v-if="etatPoint(controle, p) === 'na'"> : {{ t('controle.na').toLowerCase() }}<template v-if="controle.raisons?.[p]"> ({{ controle.raisons[p] }})</template></template>
          </li></ul>
          <p v-if="controle.note" class="texte">{{ controle.note }}</p>
        </template>
      </div>
      <div v-if="retours.length" class="carte">
        <h2>{{ t('reparations.retoursGarantie') }}</h2>
        <ul><li v-for="x in retours" :key="x.id"><RouterLink :to="`/reparations/${x.id}`">{{ x.numero ?? t('commun.provisoire') }}</RouterLink> — {{ libelleStatut(x.statut) }}</li></ul>
      </div>
    </section>

    <section v-else-if="onglet === 'diagnostic'" class="carte">
      <h2>{{ t('reparations.onglets.diagnostic') }}</h2>
      <textarea v-model="brouillon.diagnostic" rows="10" :readonly="!peutModifier" :placeholder="t('reparations.diagnosticAide')"></textarea>
      <Bouton v-if="peutModifier" @click="enregistrer">{{ t('commun.enregistrer') }}</Bouton>
    </section>

    <section v-else-if="onglet === 'devis'" class="carte">
      <OngletFacturation :reparation-id="r.id" :client-id="r.client_id" :statut-reparation="r.statut" />
    </section>

    <section v-else-if="onglet === 'mesures'" class="carte">
      <OngletMesures :reparation-id="r.id" :profil="r.profil_tolerance" :terminee="terminee" />
    </section>

    <section v-else-if="onglet === 'photos'" class="carte">
      <OngletPhotos :reparation-id="r.id" :statut="r.statut" />
    </section>

    <section v-else-if="onglet === 'travaux'" class="carte">
      <Chronometre :reparation-id="r.id" />
    </section>

    <section v-else-if="onglet === 'pieces'" class="carte">
      <PiecesReparation :reparation-id="r.id" :terminee="terminee" />
    </section>

    <section v-else-if="onglet === 'historique'" class="carte">
      <h2>{{ t('reparations.onglets.historique') }}</h2>
      <ol class="historique">
        <li v-for="h in historique" :key="h.id">
          <time>{{ formaterDate(h.created_at) }} {{ h.created_at.slice(11, 16) }}</time>
          <span><BadgeStatut v-if="h.ancien_statut" :statut="h.ancien_statut" /> → <BadgeStatut :statut="h.nouveau_statut" /></span>
          <small v-if="h.qui">{{ h.qui }}</small>
          <p v-if="h.commentaire" class="texte">{{ h.commentaire }}</p>
        </li>
      </ol>
    </section>

    <section v-else class="carte a-venir">
      <p>{{ t('commun.aVenir', { etape: { photos: 'B7' }[onglet] ?? '' }) }}</p>
    </section>

    <ModaleStatut v-model:ouverte="modaleStatut" :reparation-id="r.id" :statut-actuel="r.statut" :controle="r.controle_qualite" />
    <ModaleRetablir v-model:ouverte="modaleRetablir" :reparation-id="r.id" :statut-avant-annulation="statutAvantAnnulation" />
  </template>
</template>

<style scoped>
.entete { display: flex; gap: 0.75rem; align-items: flex-start; flex-wrap: wrap; margin-bottom: 1rem; }
.titre { flex: 1; min-width: 16rem; }
.titre h1 { display: flex; gap: 0.6rem; align-items: center; margin: 0; }
.titre p { margin: 0.25rem 0; }
.actions { display: flex; gap: 0.5rem; flex-wrap: wrap; }
.bandeau-garantie { display: flex; gap: 0.5rem; align-items: center; padding: 0.6rem 0.9rem; margin-bottom: 1rem; border: 2px solid var(--succes); border-radius: var(--rayon); }
.onglets { display: flex; gap: 0.25rem; overflow-x: auto; border-bottom: 1px solid var(--bord); margin-bottom: 1rem; }
.onglets button { min-height: var(--tactile); padding: 0 1rem; border: 0; border-bottom: 3px solid transparent; background: none; color: var(--texte); cursor: pointer; white-space: nowrap; }
.onglets button.actif { border-bottom-color: var(--accent); font-weight: 650; }
.grille { display: grid; grid-template-columns: repeat(auto-fit, minmax(300px, 1fr)); gap: 1rem; }
.carte { display: flex; flex-direction: column; gap: 0.6rem; }
h2 { margin: 0.2rem 0; font-size: 1.05rem; }
dl { display: grid; grid-template-columns: auto 1fr; gap: 0.4rem 1rem; margin: 0; align-items: center; }
dt { opacity: 0.7; }
dd { margin: 0; }
input, select, textarea { min-height: var(--tactile); padding: 0.4rem 0.7rem; border: 1px solid var(--bord); border-radius: var(--rayon); background: var(--surface); font: inherit; }
.texte { white-space: pre-wrap; margin: 0; }
.etat { list-style: none; padding: 0; margin: 0; columns: 2; }
.etat li { opacity: 0.6; }
.etat li.oui { opacity: 1; }
.ok { color: var(--succes); font-weight: 650; }
.historique { list-style: none; padding: 0; margin: 0; display: flex; flex-direction: column; gap: 0.8rem; }
.historique li { display: grid; grid-template-columns: 9rem 1fr; gap: 0.2rem 1rem; padding-bottom: 0.6rem; border-bottom: 1px solid var(--bord); }
.historique .texte, .historique small { grid-column: 2; }
.a-venir { opacity: 0.8; }
.suivi-en-ligne { display: flex; flex-direction: column; gap: 0.3rem; padding-top: 0.5rem; border-top: 1px solid var(--bord); }
.boutons-suivi { display: flex; flex-wrap: wrap; gap: 0.5rem; align-items: center; }
</style>
