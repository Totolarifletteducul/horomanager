<script setup lang="ts">
// Fiche montre : caractéristiques, propriétaire, historique de ses réparations,
// alerte si une réparation précédente est encore sous garantie. Le propriétaire
// de l'atelier peut changer le client de la montre, ou la supprimer si elle n'a
// aucune réparation (saisie par erreur).
import { useQuery } from '@powersync/vue'
import { ArrowLeft, ArrowRightLeft, Pencil, ShieldCheck, Trash2 } from '@lucide/vue'
import { computed, ref } from 'vue'
import { useRouter } from 'vue-router'
import { nomComplet } from '../clients'
import FormulaireMontre from '../components/montres/FormulaireMontre.vue'
import ModaleChangerProprietaire from '../components/montres/ModaleChangerProprietaire.vue'
import ModaleSupprimerMontre from '../components/montres/ModaleSupprimerMontre.vue'
import BadgeStatut from '../components/ui/BadgeStatut.vue'
import Bouton from '../components/ui/Bouton.vue'
import TableauTriable from '../components/ui/TableauTriable.vue'
import { aujourdhui, formaterDate } from '../format'
import { t } from '../i18n'
import { role } from '../session'

const props = defineProps<{ id: string }>()
const router = useRouter()
const params = computed(() => [props.id])

const { data: lignes, isLoading } = useQuery<Record<string, string | number | null> & { id: string }>(
  `SELECT m.*, c.prenom AS client_prenom, c.nom AS client_nom, c.telephone AS client_telephone
     FROM montres m LEFT JOIN clients c ON c.id = m.client_id WHERE m.id = ?`, params)
const montre = computed(() => lignes.value[0] ?? null)

const { data: reparations } = useQuery<Record<string, string | number | null>>(
  `SELECT id, COALESCE(numero, '') AS numero, statut, substr(date_reception, 1, 10) AS recue_le,
          substr(date_rendue, 1, 10) AS rendue_le, fin_garantie, demande_client
     FROM reparations WHERE montre_id = ? ORDER BY date_reception DESC`, params)

/** Réparation encore sous garantie (fin de garantie aujourd'hui ou plus tard). */
const sousGarantie = computed(() =>
  reparations.value.find((r) => r.fin_garantie && String(r.fin_garantie).slice(0, 10) >= aujourdhui()) ?? null,
)

const edition = ref(false)
const deplacement = ref(false)
const suppression = ref(false)
const proprio = computed(() => role.value === 'proprietaire')
const nomClient = computed(() => (montre.value ? nomComplet({ prenom: montre.value.client_prenom as string, nom: String(montre.value.client_nom ?? '') }) : ''))
const libelleMontre = computed(() => (montre.value ? `${montre.value.marque} ${montre.value.modele ?? ''}`.trim() : ''))
function apresSuppression() {
  const client = montre.value?.client_id
  router.push(client ? `/clients/${client}` : '/montres')
}
const colonnes = computed(() => [
  { cle: 'numero', titre: 'N°' }, { cle: 'statut', titre: t('reparations.statut') },
  { cle: 'recue_le', titre: t('reparations.recueLe') }, { cle: 'rendue_le', titre: t('reparations.rendueLe') },
  { cle: 'fin_garantie', titre: t('reparations.finGarantie') }, { cle: 'demande_client', titre: t('reparations.demande') },
])
</script>

<template>
  <RouterLink to="/montres" class="retour"><ArrowLeft :size="18" />{{ t('menu.montres') }}</RouterLink>
  <p v-if="isLoading" class="aide">{{ t('commun.chargement') }}</p>
  <p v-else-if="!montre" class="carte">{{ t('montres.introuvable') }}</p>
  <template v-else>
    <div class="entete">
      <h1>{{ montre.marque }} {{ montre.modele }}</h1>
      <div class="actions">
        <Bouton variante="secondaire" @click="edition = true"><Pencil :size="18" aria-hidden="true" />{{ t('montres.modifier') }}</Bouton>
        <Bouton v-if="proprio" variante="secondaire" @click="deplacement = true"><ArrowRightLeft :size="18" aria-hidden="true" />{{ t('montres.deplacer.titre') }}</Bouton>
        <Bouton v-if="proprio" variante="danger" :desactive="reparations.length > 0" :title="reparations.length ? t('montres.supprimer.aide') : undefined" @click="suppression = true">
          <Trash2 :size="18" aria-hidden="true" />{{ t('montres.supprimer.bouton') }}
        </Bouton>
      </div>
    </div>
    <p v-if="proprio && reparations.length" class="aide aide-droite">{{ t('montres.supprimer.aide') }}</p>

    <div v-if="sousGarantie" class="garantie" role="alert">
      <ShieldCheck :size="26" aria-hidden="true" />
      <div>
        <strong>{{ t('montres.sousGarantie') }}</strong>
        <p>{{ t('montres.sousGarantieDetail', { numero: String(sousGarantie.numero || t('commun.provisoire')), date: formaterDate(String(sousGarantie.fin_garantie)) }) }}</p>
      </div>
      <Bouton variante="secondaire" @click="router.push(`/reparations/nouvelle?origine=${sousGarantie.id}`)">{{ t('reparations.retourGarantie') }}</Bouton>
    </div>

    <div class="grille">
      <section class="carte">
        <h2>{{ t('montres.caracteristiques') }}</h2>
        <dl>
          <dt>{{ t('montres.reference') }}</dt><dd>{{ montre.reference }}</dd>
          <dt>{{ t('montres.numeroSerie') }}</dt><dd class="serie">{{ montre.numero_serie }}</dd>
          <dt>{{ t('montres.calibre') }}</dt><dd>{{ montre.calibre }}</dd>
          <dt>{{ t('montres.annee') }}</dt><dd>{{ montre.annee }}</dd>
        </dl>
        <p v-if="montre.notes" class="notes">{{ montre.notes }}</p>
      </section>
      <section class="carte">
        <h2>{{ t('montres.proprietaire') }}</h2>
        <RouterLink :to="`/clients/${montre.client_id}`" class="client">
          {{ nomComplet({ prenom: montre.client_prenom as string, nom: String(montre.client_nom ?? '') }) }}
        </RouterLink>
        <p v-if="montre.client_telephone">{{ montre.client_telephone }}</p>
      </section>
    </div>

    <section class="carte bloc">
      <h2>{{ t('montres.historique') }}</h2>
      <TableauTriable :colonnes="colonnes" :lignes="reparations" @choisir="(r) => router.push({ path: '/reparations', query: { id: String(r.id) } })">
        <template #cellule-numero="{ ligne }">
          <strong v-if="ligne.numero">{{ ligne.numero }}</strong><span v-else class="provisoire">{{ t('commun.provisoire') }}</span>
        </template>
        <template #cellule-statut="{ ligne }"><BadgeStatut :statut="String(ligne.statut)" /></template>
        <template #cellule-recue_le="{ ligne }">{{ formaterDate(String(ligne.recue_le ?? '')) }}</template>
        <template #cellule-rendue_le="{ ligne }">{{ formaterDate(String(ligne.rendue_le ?? '')) }}</template>
        <template #cellule-fin_garantie="{ ligne }">{{ formaterDate(String(ligne.fin_garantie ?? '')) }}</template>
      </TableauTriable>
    </section>
    <FormulaireMontre v-model:ouverte="edition" :montre="montre" @ouvrir-existante="(mid) => router.push(`/montres/${mid}`)" />
    <ModaleChangerProprietaire v-if="proprio" v-model:ouverte="deplacement" :montre-id="montre.id" :client-actuel-id="String(montre.client_id)"
      :client-actuel-nom="nomClient" :nb-reparations="reparations.length" />
    <ModaleSupprimerMontre v-if="proprio" v-model:ouverte="suppression" :montre-id="montre.id" :libelle="libelleMontre" @supprimee="apresSuppression" />
  </template>
</template>

<style scoped>
.retour { display: inline-flex; align-items: center; gap: 0.3rem; margin-bottom: 0.5rem; min-height: var(--tactile); }
.entete { display: flex; justify-content: space-between; align-items: center; gap: 1rem; flex-wrap: wrap; margin-bottom: 0.5rem; }
.actions { display: flex; gap: 0.5rem; flex-wrap: wrap; }
.aide-droite { text-align: right; margin: 0 0 0.8rem; }
.garantie {
  display: flex; gap: 0.8rem; align-items: flex-start; margin-bottom: 1rem; padding: 0.9rem 1rem;
  border: 2px solid var(--succes); border-radius: var(--rayon-grand); background: var(--surface);
}
.garantie svg { color: var(--succes); flex: none; }
.garantie p { margin: 0.2rem 0 0; }
.grille { display: grid; grid-template-columns: 2fr 1fr; gap: 1rem; }
@media (max-width: 800px) { .grille { grid-template-columns: 1fr; } }
dl { display: grid; grid-template-columns: max-content 1fr; gap: 0.4rem 1rem; margin: 0; }
dt { color: var(--texte-doux); }
dd { margin: 0; }
.serie { font-variant-numeric: tabular-nums; letter-spacing: 0.03em; }
.notes { white-space: pre-line; background: var(--surface-2); padding: 0.6rem 0.8rem; border-radius: var(--rayon); margin-top: 0.8rem; }
.client { font-weight: 600; font-size: 1.1rem; }
.bloc { margin-top: 1rem; }
.provisoire { background: #fff3cd; color: #7a5b00; padding: 0.1rem 0.6rem; border-radius: 999px; font-size: 0.9rem; }
</style>
