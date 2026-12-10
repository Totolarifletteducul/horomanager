<script setup lang="ts">
// Tableau de bord, calculé sur la base locale (à jour même hors-ligne).
import { useQuery } from '@powersync/vue'
import { Download, Phone } from '@lucide/vue'
import { computed, ref } from 'vue'
import BadgesAlertes from '../components/reparations/BadgesAlertes.vue'
import BadgeStatut from '../components/ui/BadgeStatut.vue'
import Bouton from '../components/ui/Bouton.vue'
import { useAlertesAtelier } from '../composables/alertesAtelier'
import { notifier } from '../composables/notifications'
import { exporterTout } from '../exportDonnees'
import { montantAPayer } from '../facturation'
import { aujourdhui, formaterDate, formaterMontant } from '../format'
import { t } from '../i18n'
import { telecharger } from '../pdf/navigateur'
import { COLONNES_SUIVI, type Alerte } from '../reparations'
import { SQL_PIECES_STOCK, type LignePieceStock } from '../requetes'
import { role, session } from '../session'
import { aCommander } from '../stock'
import { chargeParHorloger, chiffreAffaires, delaiMoyen, joursEntre, plusFrequents, tauxAcceptation, tempsVenduVsReel, type LigneVendue } from '../tableauDeBord'

const proprio = computed(() => role.value === 'proprietaire')
const maintenant = new Date()
const moisCourant = aujourdhui().slice(0, 7)

// ----- Atelier ---------------------------------------------------------------
const { actives, compte } = useAlertesAtelier()
const ALERTES: Alerte[] = ['en_retard', 'bloquee', 'devis_sans_reponse', 'non_retiree']
const parStatut = computed(() => COLONNES_SUIVI.map((s) => ({ statut: s, nb: actives.value.filter((r) => r.statut === s).length })))

const { data: telephones } = useQuery<{ id: string; telephone: string | null }>(
  "SELECT r.id, c.telephone FROM reparations r LEFT JOIN clients c ON c.id = r.client_id WHERE r.statut = 'prete'")
const pretes = computed(() => actives.value.filter((r) => r.statut === 'prete')
  .map((r) => ({ ...r, jours: r.depuis ? joursEntre(r.depuis, maintenant) : 0, telephone: telephones.value.find((x) => x.id === r.id)?.telephone ?? null }))
  .sort((a, b) => b.jours - a.jours))

// ----- À faire aujourd'hui ------------------------------------------------------
const { data: pieces } = useQuery<LignePieceStock>(SQL_PIECES_STOCK)
const nbACommander = computed(() => pieces.value.filter((p) => p.actif && aCommander(p.physique - p.reserve, p.seuil_alerte, p.en_commande)).length)
const devisARelancer = computed(() => actives.value.filter((r) => r.alertes.includes('devis_sans_reponse')))
const clientsAAppeler = computed(() => pretes.value.filter((r) => r.alertes.includes('non_retiree')))
const enRetard = computed(() => actives.value.filter((r) => r.alertes.includes('en_retard')))

// ----- Charge par horloger -------------------------------------------------------
const { data: charge } = useQuery<{ horloger_id: string | null; horloger: string | null; minutes_estimees: number | null; minutes_passees: number }>(`
  SELECT r.horloger_id, m.nom_affiche AS horloger,
         (SELECT SUM(dl.quantite * p.temps_minutes) FROM devis d JOIN devis_lignes dl ON dl.devis_id = d.id
            JOIN prestations p ON p.id = dl.prestation_id
           WHERE d.reparation_id = r.id AND d.statut IN ('brouillon', 'envoye', 'accepte')) AS minutes_estimees,
         COALESCE((SELECT SUM(tp.minutes) FROM temps_passes tp WHERE tp.reparation_id = r.id), 0) AS minutes_passees
    FROM reparations r LEFT JOIN membres m ON m.id = r.horloger_id
   WHERE r.statut NOT IN ('prete', 'rendue', 'annulee')`)
const chargeHorlogers = computed(() => chargeParHorloger(charge.value))

// ----- Délais et devis -------------------------------------------------------------
const { data: rendues } = useQuery<{ date_reception: string; date_rendue: string | null }>(
  "SELECT date_reception, date_rendue FROM reparations WHERE statut = 'rendue' AND date_rendue >= date('now', '-40 days')")
const delai = computed(() => delaiMoyen(rendues.value, maintenant))
const { data: devisRecents } = useQuery<{ statut: string }>("SELECT statut FROM devis WHERE created_at >= date('now', '-90 days')")
const acceptation = computed(() => tauxAcceptation(devisRecents.value))

// ----- Chiffres (propriétaire) ------------------------------------------------------
const { data: facturesMois } = useQuery<{ total: number | null; devise: string }>(
  "SELECT total_ttc_centimes AS total, devise FROM factures WHERE statut = 'emise' AND substr(emise_le, 1, 7) = ?", [moisCourant])
const { data: avoirsMois } = useQuery<{ total: number | null; devise: string }>(
  "SELECT v.total_ttc_centimes AS total, f.devise FROM avoirs v JOIN factures f ON f.id = v.facture_id WHERE v.statut = 'emis' AND substr(v.emis_le, 1, 7) = ?", [moisCourant])
const chiffres = computed(() => chiffreAffaires(
  facturesMois.value.map((f) => ({ total: montantAPayer(f.total ?? 0, f.devise) })),
  avoirsMois.value.map((a) => ({ total: montantAPayer(a.total ?? 0, a.devise) }))))
const { data: vendues } = useQuery<LigneVendue>(`
  SELECT f.reparation_id, p.libelle AS prestation, fl.quantite * p.temps_minutes AS minutes_vendues
    FROM facture_lignes fl JOIN factures f ON f.id = fl.facture_id JOIN prestations p ON p.id = fl.prestation_id
   WHERE f.statut = 'emise' AND f.reparation_id IS NOT NULL AND p.temps_minutes > 0 AND f.emise_le >= date('now', '-180 days')`)
const { data: reels } = useQuery<{ reparation_id: string; minutes: number }>(
  'SELECT reparation_id, SUM(minutes) AS minutes FROM temps_passes WHERE minutes IS NOT NULL GROUP BY reparation_id')
const venduReel = computed(() => tempsVenduVsReel(vendues.value, new Map(reels.value.map((r) => [r.reparation_id, r.minutes]))))

// ----- Marques et calibres ------------------------------------------------------------
const { data: montresRecues } = useQuery<{ marque: string | null; calibre: string | null }>(
  "SELECT m.marque, m.calibre FROM reparations r JOIN montres m ON m.id = r.montre_id WHERE r.date_reception >= date('now', '-365 days')")
const marques = computed(() => plusFrequents(montresRecues.value.map((m) => m.marque)))
const calibres = computed(() => plusFrequents(montresRecues.value.map((m) => m.calibre)))

// ----- Export ----------------------------------------------------------------------------
const exportEnCours = ref(false)
async function exporter() {
  exportEnCours.value = true
  try {
    const { blob, nbLignes } = await exporterTout()
    telecharger(blob, `horomanager-export-${aujourdhui()}.zip`)
    notifier('succes', t('tableauDeBord.exportFait', { n: nbLignes }))
  } finally {
    exportEnCours.value = false
  }
}
const heures = (h: number) => (h === Math.round(h) ? `${h} h` : `${h.toFixed(1).replace('.', ',')} h`)
</script>

<template>
  <div class="entete">
    <h1>{{ t('tableauDeBord.bienvenue', { nom: session?.utilisateur.nom_affiche ?? '' }) }}</h1>
    <Bouton v-if="proprio" variante="secondaire" :desactive="exportEnCours" @click="exporter"><Download :size="16" aria-hidden="true" />{{ t('tableauDeBord.export') }}</Bouton>
  </div>

  <div class="tuiles">
    <RouterLink to="/reparations" class="carte tuile"><span class="valeur">{{ actives.length }}</span><span>{{ t('tableauDeBord.aLAtelier') }}</span></RouterLink>
    <RouterLink v-for="a in ALERTES" :key="a" :to="{ path: '/reparations', query: { alerte: a } }" class="carte tuile" :class="{ alerte: compte[a] > 0 }">
      <span class="valeur">{{ compte[a] }}</span><span>{{ t(`alertes.${a}`) }}</span>
    </RouterLink>
    <div class="carte tuile"><span class="valeur">{{ delai === null ? '—' : String(delai).replace('.', ',') }}</span><span>{{ t('tableauDeBord.delaiMoyen') }}</span></div>
  </div>

  <div class="statuts">
    <RouterLink v-for="s in parStatut" :key="s.statut" to="/reparations" class="statut"><BadgeStatut :statut="s.statut" /><strong>{{ s.nb }}</strong></RouterLink>
  </div>

  <div class="grille">
    <section class="carte">
      <h2>{{ t('tableauDeBord.aFaire') }}</h2>
      <ul class="liste">
        <li v-if="nbACommander"><RouterLink :to="{ path: '/stock', query: { onglet: 'aCommander' } }">{{ t('tableauDeBord.piecesACommander', { n: nbACommander }) }}</RouterLink></li>
        <li v-for="r in devisARelancer" :key="'d' + r.id">{{ t('tableauDeBord.devisARelancer') }} : <RouterLink :to="`/reparations/${r.id}`">{{ r.numero ?? t('commun.provisoire') }}</RouterLink> — {{ r.client }}</li>
        <li v-for="r in clientsAAppeler" :key="'c' + r.id">
          <Phone :size="14" aria-hidden="true" /> {{ t('tableauDeBord.appeler', { client: r.client, jours: r.jours }) }}
          <a v-if="r.telephone" :href="`tel:${r.telephone}`">{{ r.telephone }}</a> — <RouterLink :to="`/reparations/${r.id}`">{{ r.numero ?? t('commun.provisoire') }}</RouterLink>
        </li>
        <li v-for="r in enRetard.slice(0, 8)" :key="'r' + r.id">{{ t('alertes.en_retard') }} : <RouterLink :to="`/reparations/${r.id}`">{{ r.numero ?? t('commun.provisoire') }}</RouterLink>
          {{ r.marque }} {{ r.modele }} — {{ t('tableauDeBord.promiseLe', { date: formaterDate(r.date_promise) }) }}</li>
        <li v-if="!nbACommander && !devisARelancer.length && !clientsAAppeler.length && !enRetard.length" class="aide">{{ t('tableauDeBord.rienAFaire') }}</li>
      </ul>
    </section>

    <section class="carte">
      <h2>{{ t('tableauDeBord.pretesNonRetirees') }}</h2>
      <ul v-if="pretes.length" class="liste">
        <li v-for="r in pretes.slice(0, 10)" :key="r.id">
          <RouterLink :to="`/reparations/${r.id}`"><strong>{{ r.numero ?? t('commun.provisoire') }}</strong> {{ r.marque }} {{ r.modele }}</RouterLink> — {{ r.client }}
          <span :class="{ rouge: r.jours > 7 }">· {{ t('tableauDeBord.depuisJours', { n: r.jours }) }}</span>
          <BadgesAlertes :alertes="r.alertes" />
        </li>
      </ul>
      <p v-else class="aide">{{ t('tableauDeBord.aucunePrete') }}</p>
    </section>

    <section class="carte">
      <h2>{{ t('tableauDeBord.charge') }}</h2>
      <table v-if="chargeHorlogers.length">
        <thead><tr><th>{{ t('reception.horloger') }}</th><th class="num">{{ t('tableauDeBord.enCours') }}</th><th class="num">{{ t('tableauDeBord.heuresRestantes') }}</th></tr></thead>
        <tbody><tr v-for="h in chargeHorlogers" :key="h.horloger_id ?? 'aucun'"><td>{{ h.horloger ?? t('reparations.nonAttribuees') }}</td><td class="num">{{ h.nb }}</td><td class="num">{{ heures(h.heuresRestantes) }}</td></tr></tbody>
      </table>
      <p class="aide">{{ t('tableauDeBord.chargeAide') }}</p>
    </section>

    <section class="carte">
      <h2>{{ t('tableauDeBord.frequents') }}</h2>
      <div class="deux">
        <div><h3>{{ t('montres.marque') }}</h3><ol><li v-for="m in marques" :key="m.valeur">{{ m.valeur }} <small>({{ m.nb }})</small></li></ol></div>
        <div><h3>{{ t('montres.calibre') }}</h3><ol><li v-for="c in calibres" :key="c.valeur">{{ c.valeur }} <small>({{ c.nb }})</small></li></ol></div>
      </div>
    </section>

    <template v-if="proprio">
      <section class="carte">
        <h2>{{ t('tableauDeBord.chiffres', { mois: moisCourant.slice(5, 7) + '.' + moisCourant.slice(0, 4) }) }}</h2>
        <dl class="chiffres">
          <dt>{{ t('tableauDeBord.ca') }}</dt><dd>{{ formaterMontant(chiffres.ca) }}</dd>
          <dt>{{ t('tableauDeBord.nbFactures') }}</dt><dd>{{ chiffres.nbFactures }}</dd>
          <dt>{{ t('tableauDeBord.panier') }}</dt><dd>{{ chiffres.panierMoyen === null ? '—' : formaterMontant(chiffres.panierMoyen) }}</dd>
          <dt>{{ t('tableauDeBord.acceptation') }}</dt><dd>{{ acceptation === null ? '—' : `${acceptation} %` }}</dd>
        </dl>
      </section>
      <section class="carte">
        <h2>{{ t('tableauDeBord.venduReel') }}</h2>
        <table v-if="venduReel.length">
          <thead><tr><th>{{ t('reception.prestation') }}</th><th class="num">{{ t('tableauDeBord.nb') }}</th><th class="num">{{ t('tableauDeBord.vendu') }}</th><th class="num">{{ t('tableauDeBord.reel') }}</th><th class="num">{{ t('tableauDeBord.ecart') }}</th></tr></thead>
          <tbody>
            <tr v-for="v in venduReel" :key="v.prestation">
              <td>{{ v.prestation }}</td><td class="num">{{ v.nb }}</td><td class="num">{{ v.venduMoyen }} min</td><td class="num">{{ v.reelMoyen }} min</td>
              <td class="num" :class="{ rouge: v.ecartPct > 15, vert: v.ecartPct <= 0 }">{{ v.ecartPct > 0 ? '+' : '' }}{{ v.ecartPct }} %</td>
            </tr>
          </tbody>
        </table>
        <p v-else class="aide">{{ t('tableauDeBord.venduReelVide') }}</p>
      </section>
    </template>
  </div>
</template>

<style scoped>
.entete { display: flex; justify-content: space-between; align-items: center; gap: 1rem; flex-wrap: wrap; }
.tuiles { display: grid; grid-template-columns: repeat(auto-fill, minmax(170px, 1fr)); gap: 0.8rem; margin: 1rem 0; }
.tuile { display: flex; flex-direction: column; gap: 0.2rem; text-decoration: none; color: var(--texte); }
a.tuile:hover { border-color: var(--accent); }
.tuile.alerte { border-color: var(--erreur, #c0392b); }
.valeur { font-size: 2rem; font-weight: 700; line-height: 1.1; }
.statuts { display: flex; flex-wrap: wrap; gap: 0.6rem; margin-bottom: 1rem; }
.statut { display: inline-flex; gap: 0.4rem; align-items: center; text-decoration: none; color: var(--texte); }
.grille { display: grid; grid-template-columns: repeat(auto-fit, minmax(360px, 1fr)); gap: 1rem; }
.carte { display: flex; flex-direction: column; gap: 0.6rem; }
h2 { margin: 0; font-size: 1.1rem; }
h3 { margin: 0 0 0.3rem; font-size: 0.95rem; }
.liste { list-style: none; padding: 0; margin: 0; display: flex; flex-direction: column; gap: 0.45rem; }
table { width: 100%; border-collapse: collapse; }
th, td { padding: 0.3rem 0.4rem; border-bottom: 1px solid var(--bord); text-align: left; }
.num { text-align: right; font-variant-numeric: tabular-nums; }
.deux { display: grid; grid-template-columns: 1fr 1fr; gap: 1rem; }
ol { margin: 0; padding-left: 1.3rem; }
.chiffres { display: grid; grid-template-columns: auto auto; gap: 0.35rem 1.5rem; margin: 0; justify-content: start; }
.chiffres dd { margin: 0; font-weight: 650; font-variant-numeric: tabular-nums; }
.rouge { color: var(--erreur, #c0392b); font-weight: 600; }
.vert { color: var(--succes); }
</style>
