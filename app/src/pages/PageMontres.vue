<script setup lang="ts">
// Liste des montres. La recherche par n° de série ignore espaces et tirets :
// une montre qui revient est retrouvée tout de suite.
import { useQuery } from '@powersync/vue'
import { Plus, Search } from '@lucide/vue'
import { computed, ref } from 'vue'
import { useRouter } from 'vue-router'
import { normaliser, normaliserSerie } from '../clients'
import FormulaireMontre from '../components/montres/FormulaireMontre.vue'
import Bouton from '../components/ui/Bouton.vue'
import TableauTriable from '../components/ui/TableauTriable.vue'
import { t } from '../i18n'

const router = useRouter()
const recherche = ref('')
const creation = ref(false)

const { data: montres, isLoading } = useQuery<Record<string, string | number | null>>(`
  SELECT m.id, m.marque, m.modele, m.reference, m.numero_serie, m.calibre,
         TRIM(COALESCE(c.prenom, '') || ' ' || COALESCE(c.nom, '')) AS client,
         (SELECT count(*) FROM reparations r WHERE r.montre_id = m.id) AS nb_reparations
    FROM montres m LEFT JOIN clients c ON c.id = m.client_id
   ORDER BY m.marque, m.modele`)

const lignes = computed(() => {
  const q = recherche.value.trim()
  if (!q) return montres.value
  const serie = normaliserSerie(q)
  const mots = normaliser(q).split(' ')
  return montres.value
    .filter((m) => {
      if (serie.length >= 3 && normaliserSerie(String(m.numero_serie ?? '')).includes(serie)) return true
      const texte = normaliser(`${m.marque} ${m.modele ?? ''} ${m.reference ?? ''} ${m.calibre ?? ''} ${m.client ?? ''}`)
      return mots.every((mot) => texte.includes(mot))
    })
    // n° de série exact en premier
    .sort((a, b) => Number(normaliserSerie(String(b.numero_serie ?? '')) === serie) - Number(normaliserSerie(String(a.numero_serie ?? '')) === serie))
})
const colonnes = computed(() => [
  { cle: 'marque', titre: t('montres.marque') },
  { cle: 'modele', titre: t('montres.modele') },
  { cle: 'reference', titre: t('montres.reference') },
  { cle: 'numero_serie', titre: t('montres.numeroSerie') },
  { cle: 'client', titre: t('clients.client') },
  { cle: 'nb_reparations', titre: t('menu.reparations'), alignement: 'droite' as const },
])
</script>

<template>
  <div class="entete">
    <h1>{{ t('menu.montres') }} <span class="compte">{{ montres.length }}</span></h1>
    <Bouton @click="creation = true"><Plus :size="20" aria-hidden="true" />{{ t('montres.nouvelle') }}</Bouton>
  </div>
  <div class="recherche">
    <Search :size="20" aria-hidden="true" />
    <input v-model="recherche" type="search" :placeholder="t('montres.rechercher')" :aria-label="t('montres.rechercher')" autofocus />
  </div>
  <div class="carte">
    <p v-if="isLoading" class="aide">{{ t('commun.chargement') }}</p>
    <TableauTriable v-else :colonnes="colonnes" :lignes="lignes" @choisir="(m) => router.push(`/montres/${m.id}`)" />
  </div>
  <FormulaireMontre v-model:ouverte="creation" @enregistre="(id) => router.push(`/montres/${id}`)" @ouvrir-existante="(id) => router.push(`/montres/${id}`)" />
</template>

<style scoped>
.entete { display: flex; justify-content: space-between; align-items: center; gap: 1rem; flex-wrap: wrap; }
.compte { color: var(--texte-doux); font-weight: 400; font-size: 1.1rem; }
.recherche {
  display: flex; align-items: center; gap: 0.6rem; margin: 0.5rem 0 1rem; padding: 0 0.9rem;
  background: var(--surface); border: 2px solid var(--bord); border-radius: var(--rayon);
}
.recherche:focus-within { border-color: var(--focus); }
.recherche input { flex: 1; min-height: 52px; border: 0; background: transparent; font-size: 1.1rem; outline: none; }
</style>
