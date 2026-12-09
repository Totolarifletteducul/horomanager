<script setup lang="ts">
// Liste des clients, recherche instantanée (nom, téléphone, email, ville).
import { useQuery } from '@powersync/vue'
import { Search, UserPlus } from '@lucide/vue'
import { computed, ref } from 'vue'
import { useRouter } from 'vue-router'
import { chercherClients, nomComplet, type ClientResume } from '../clients'
import FormulaireClient from '../components/clients/FormulaireClient.vue'
import Bouton from '../components/ui/Bouton.vue'
import TableauTriable from '../components/ui/TableauTriable.vue'
import { t } from '../i18n'

const router = useRouter()
const recherche = ref('')
const creation = ref(false)

const { data: clients, isLoading } = useQuery<ClientResume & { nb_montres: number; nb_reparations: number }>(`
  SELECT c.id, c.prenom, c.nom, c.email, c.telephone, c.ville,
         (SELECT count(*) FROM montres m WHERE m.client_id = c.id) AS nb_montres,
         (SELECT count(*) FROM reparations r WHERE r.client_id = c.id) AS nb_reparations
    FROM clients c WHERE c.anonymise_le IS NULL ORDER BY c.nom, c.prenom`)

const lignes = computed(() =>
  chercherClients(clients.value, recherche.value).map((c) => ({ ...c, nom_complet: nomComplet(c) })),
)
const colonnes = computed(() => [
  { cle: 'nom_complet', titre: t('clients.nom') },
  { cle: 'telephone', titre: t('clients.telephone') },
  { cle: 'email', titre: t('clients.email') },
  { cle: 'ville', titre: t('clients.ville') },
  { cle: 'nb_reparations', titre: t('menu.reparations'), alignement: 'droite' as const },
])
</script>

<template>
  <div class="entete">
    <h1>{{ t('menu.clients') }} <span class="compte">{{ clients.length }}</span></h1>
    <Bouton @click="creation = true"><UserPlus :size="20" aria-hidden="true" />{{ t('clients.nouveau') }}</Bouton>
  </div>
  <div class="recherche">
    <Search :size="20" aria-hidden="true" />
    <input v-model="recherche" type="search" :placeholder="t('clients.rechercher')" :aria-label="t('clients.rechercher')" autofocus />
  </div>
  <div class="carte">
    <p v-if="isLoading" class="aide">{{ t('commun.chargement') }}</p>
    <TableauTriable v-else :colonnes="colonnes" :lignes="lignes" @choisir="(c) => router.push(`/clients/${c.id}`)" />
  </div>
  <FormulaireClient v-model:ouverte="creation" :nom-propose="recherche && !/\d/.test(recherche) ? recherche : ''"
    @enregistre="(id) => router.push(`/clients/${id}`)" @ouvrir-existant="(id) => router.push(`/clients/${id}`)" />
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
