<script setup lang="ts">
// Page d'attente d'un module (remplie aux étapes B2 à B9).
// Pour « Réparations », un aperçu montre les briques communes en action :
// tableau triable + badge de statut, lus dans la base locale.
import { useQuery } from '@powersync/vue'
import { computed } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import BadgeStatut from '../components/ui/BadgeStatut.vue'
import TableauTriable from '../components/ui/TableauTriable.vue'
import { t } from '../i18n'

const props = defineProps<{ module: string }>()
const route = useRoute()
const router = useRouter()

const selection = computed(() => (typeof route.query.id === 'string' ? route.query.id : null))

const { data: reparations } = useQuery<Record<string, unknown>>(
  `SELECT r.id, COALESCE(r.numero, '') AS numero, r.statut, m.marque || ' ' || COALESCE(m.modele, '') AS montre,
          TRIM(COALESCE(c.prenom, '') || ' ' || COALESCE(c.nom, '')) AS client, substr(r.date_reception, 1, 10) AS recue_le
     FROM reparations r
     LEFT JOIN montres m ON m.id = r.montre_id
     LEFT JOIN clients c ON c.id = r.client_id
    ORDER BY r.created_at DESC LIMIT 100`,
)
const colonnes = computed(() => [
  { cle: 'numero', titre: 'N°' },
  { cle: 'statut', titre: 'Statut' },
  { cle: 'montre', titre: t('menu.montres') },
  { cle: 'client', titre: t('menu.clients') },
  { cle: 'recue_le', titre: t('statuts.recue') },
])
</script>

<template>
  <h1>{{ t(`pages.${props.module}.titre`) }}</h1>
  <p class="aide">{{ t('commun.aVenir', { etape: t(`pages.${props.module}.etape`) }) }}</p>
  <p v-if="selection" class="carte">{{ t('commun.selection', { id: selection }) }}</p>

  <div v-if="props.module === 'reparations'" class="carte">
    <TableauTriable :colonnes="colonnes" :lignes="reparations" @choisir="(l) => router.replace({ query: { id: String(l.id) } })">
      <template #cellule-numero="{ ligne }">
        <strong v-if="ligne.numero">{{ ligne.numero }}</strong>
        <span v-else class="provisoire">{{ t('commun.provisoire') }}</span>
      </template>
      <template #cellule-statut="{ ligne }"><BadgeStatut :statut="String(ligne.statut)" /></template>
    </TableauTriable>
  </div>
</template>

<style scoped>
.carte { margin-top: 1rem; }
.provisoire { background: #fff3cd; color: #7a5b00; padding: 0.1rem 0.6rem; border-radius: 999px; font-size: 0.9rem; }
</style>
