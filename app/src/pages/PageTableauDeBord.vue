<script setup lang="ts">
// Tableau de bord provisoire (le vrai arrive à l'étape B8) : quelques compteurs
// lus dans la base locale, pour voir que tout est branché.
import { useQuery } from '@powersync/vue'
import { computed } from 'vue'
import { t } from '../i18n'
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
</script>

<template>
  <h1>{{ t('tableauDeBord.bienvenue', { nom: session?.utilisateur.nom_affiche ?? '' }) }}</h1>
  <div class="tuiles">
    <RouterLink v-for="tuile in tuiles" :key="tuile.libelle" :to="tuile.lien" class="carte tuile">
      <span class="valeur">{{ tuile.valeur }}</span>
      <span>{{ tuile.libelle }}</span>
    </RouterLink>
  </div>
  <p class="aide">{{ t('commun.aVenir', { etape: t('pages.tableauDeBord.etape') }) }}</p>
</template>

<style scoped>
.tuiles { display: grid; grid-template-columns: repeat(auto-fill, minmax(200px, 1fr)); gap: 1rem; margin: 1rem 0 1.5rem; }
.tuile { display: flex; flex-direction: column; gap: 0.2rem; text-decoration: none; color: var(--texte); }
.tuile:hover { border-color: var(--accent); }
.valeur { font-size: 2.2rem; font-weight: 700; line-height: 1.1; }
</style>
