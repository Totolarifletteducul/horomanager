<script setup lang="ts">
// Tableau de bord provisoire (le vrai arrive à l'étape B8) : quelques compteurs
// lus dans la base locale, pour voir que tout est branché.
import { useQuery } from '@powersync/vue'
import { computed } from 'vue'
import BadgesAlertes from '../components/reparations/BadgesAlertes.vue'
import { useAlertesAtelier } from '../composables/alertesAtelier'
import { formaterDate } from '../format'
import { t } from '../i18n'
import type { Alerte } from '../reparations'
import { session } from '../session'

const { data } = useQuery<{ en_cours: number; pretes: number; clients: number; montres: number }>(`
  SELECT
    (SELECT count(*) FROM reparations WHERE statut NOT IN ('prete', 'rendue', 'annulee')) AS en_cours,
    (SELECT count(*) FROM reparations WHERE statut = 'prete') AS pretes,
    (SELECT count(*) FROM clients WHERE anonymise_le IS NULL) AS clients,
    (SELECT count(*) FROM montres) AS montres`)

const chiffres = computed(() => data.value[0] ?? { en_cours: 0, pretes: 0, clients: 0, montres: 0 })
const tuiles = computed(() => [
  { libelle: t('tableauDeBord.enCours'), valeur: chiffres.value.en_cours, lien: '/reparations' },
  { libelle: t('tableauDeBord.pretes'), valeur: chiffres.value.pretes, lien: '/reparations' },
  { libelle: t('tableauDeBord.clients'), valeur: chiffres.value.clients, lien: '/clients' },
  { libelle: t('tableauDeBord.montres'), valeur: chiffres.value.montres, lien: '/montres' },
])

const { actives, compte } = useAlertesAtelier()
const ALERTES: Alerte[] = ['en_retard', 'bloquee', 'devis_sans_reponse', 'non_retiree']
const aSurveiller = computed(() => actives.value.filter((l) => l.alertes.length > 0).slice(0, 10))
</script>

<template>
  <h1>{{ t('tableauDeBord.bienvenue', { nom: session?.utilisateur.nom_affiche ?? '' }) }}</h1>
  <div class="tuiles">
    <RouterLink v-for="tuile in tuiles" :key="tuile.libelle" :to="tuile.lien" class="carte tuile">
      <span class="valeur">{{ tuile.valeur }}</span>
      <span>{{ tuile.libelle }}</span>
    </RouterLink>
  </div>
  <h2>{{ t('alertes.titre') }}</h2>
  <div class="tuiles">
    <RouterLink v-for="a in ALERTES" :key="a" :to="{ path: '/reparations', query: { alerte: a } }" class="carte tuile" :class="{ alerte: compte[a] > 0 }">
      <span class="valeur">{{ compte[a] }}</span>
      <span>{{ t(`alertes.${a}`) }}</span>
    </RouterLink>
  </div>
  <section v-if="aSurveiller.length" class="carte">
    <h2>{{ t('alertes.aSurveiller') }}</h2>
    <ul class="liste">
      <li v-for="r in aSurveiller" :key="r.id">
        <RouterLink :to="`/reparations/${r.id}`"><strong>{{ r.numero ?? t('commun.provisoire') }}</strong> {{ r.marque }} {{ r.modele }} — {{ r.client }}</RouterLink>
        <small v-if="r.date_promise">{{ formaterDate(r.date_promise) }}</small>
        <BadgesAlertes :alertes="r.alertes" />
      </li>
    </ul>
  </section>
  <p class="aide">{{ t('commun.aVenir', { etape: t('pages.tableauDeBord.etape') }) }}</p>
</template>

<style scoped>
.tuiles { display: grid; grid-template-columns: repeat(auto-fill, minmax(200px, 1fr)); gap: 1rem; margin: 1rem 0 1.5rem; }
.tuile { display: flex; flex-direction: column; gap: 0.2rem; text-decoration: none; color: var(--texte); }
.tuile:hover { border-color: var(--accent); }
.tuile.alerte { border-color: var(--erreur, #c0392b); }
.liste { list-style: none; padding: 0; margin: 0; display: flex; flex-direction: column; gap: 0.5rem; }
.liste li { display: flex; flex-wrap: wrap; gap: 0.6rem; align-items: center; }
.valeur { font-size: 2.2rem; font-weight: 700; line-height: 1.1; }
</style>
