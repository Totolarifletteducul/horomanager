<script setup lang="ts">
// Choisir un client dans un formulaire (réception, montre…), avec création
// rapide sans quitter le formulaire. Les coordonnées s'affichent dès le choix.
import { useQuery } from '@powersync/vue'
import { UserPlus } from '@lucide/vue'
import { computed, ref } from 'vue'
import { chercherClients, nomComplet, type ClientResume } from '../../clients'
import { t } from '../../i18n'
import Bouton from '../ui/Bouton.vue'
import SelecteurRecherche, { type Option } from '../ui/SelecteurRecherche.vue'
import FormulaireClient from './FormulaireClient.vue'

const clientId = defineModel<string | null>({ default: null })
defineProps<{ libelle?: string }>()

const { data: clients } = useQuery<ClientResume & { adresse: string | null; code_postal: string | null }>(
  `SELECT id, civilite, prenom, nom, email, telephone, adresse, code_postal, ville
     FROM clients WHERE anonymise_le IS NULL ORDER BY nom, prenom`,
)
const options = computed(() =>
  clients.value.map((c) => ({ valeur: c.id, libelle: nomComplet(c), detail: [c.telephone, c.email, c.ville].filter(Boolean).join(' · ') })),
)
const choisi = computed(() => clients.value.find((c) => c.id === clientId.value) ?? null)
const creation = ref(false)

// Même recherche que la liste des clients (nom, email, ville, téléphone sans espaces)
function filtrer(_options: Option[], recherche: string): Option[] {
  const ids = chercherClients(clients.value, recherche).map((c) => c.id)
  const parId = new Map(options.value.map((o) => [o.valeur, o]))
  return ids.map((id) => parId.get(id)!).filter(Boolean)
}
</script>

<template>
  <div class="choix">
    <div class="ligne">
      <SelecteurRecherche v-model="clientId" :libelle="libelle ?? t('clients.client')" :options="options" :filtre="filtrer" :placeholder="t('clients.rechercher')" class="selecteur" />
      <Bouton variante="secondaire" @click="creation = true"><UserPlus :size="20" aria-hidden="true" />{{ t('clients.nouveau') }}</Bouton>
    </div>
    <div v-if="choisi" class="coordonnees">
      <strong>{{ [choisi.civilite, nomComplet(choisi)].filter(Boolean).join(' ') }}</strong>
      <span v-if="choisi.telephone">{{ choisi.telephone }}</span>
      <span v-if="choisi.email">{{ choisi.email }}</span>
      <span v-if="choisi.adresse || choisi.ville">{{ [choisi.adresse, [choisi.code_postal, choisi.ville].filter(Boolean).join(' ')].filter(Boolean).join(', ') }}</span>
    </div>
    <FormulaireClient v-model:ouverte="creation" @enregistre="(id) => (clientId = id)" @ouvrir-existant="(id) => (clientId = id)" />
  </div>
</template>

<style scoped>
.choix { display: flex; flex-direction: column; gap: 0.6rem; }
.ligne { display: flex; gap: 0.6rem; align-items: flex-end; }
.selecteur { flex: 1; }
.coordonnees {
  display: flex; flex-wrap: wrap; gap: 0.3rem 1.2rem; padding: 0.6rem 0.8rem;
  background: var(--surface-2); border-radius: var(--rayon);
}
</style>
