<script setup lang="ts">
// Fiche client : coordonnées, montres, réparations, total dépensé,
// consentement aux relances ; RGPD (export, anonymisation) pour le propriétaire.
import { useQuery } from '@powersync/vue'
import { ArrowLeft, Download, Pencil, Plus, ShieldAlert } from '@lucide/vue'
import { computed, ref } from 'vue'
import { useRouter } from 'vue-router'
import { anonymiserClient } from '../api'
import { nomComplet } from '../clients'
import FormulaireClient from '../components/clients/FormulaireClient.vue'
import FormulaireMontre from '../components/montres/FormulaireMontre.vue'
import BadgeStatut from '../components/ui/BadgeStatut.vue'
import Bouton from '../components/ui/Bouton.vue'
import Modale from '../components/ui/Modale.vue'
import TableauTriable from '../components/ui/TableauTriable.vue'
import { notifier } from '../composables/notifications'
import { modifier } from '../donnees'
import { formaterDate, formaterMontant } from '../format'
import { t } from '../i18n'
import { telechargerExport } from '../rgpd'
import { horsLigneSimule, role } from '../session'

const props = defineProps<{ id: string }>()
const router = useRouter()
const params = computed(() => [props.id])

const { data: lignesClient, isLoading } = useQuery<Record<string, string | number | null> & { id: string }>(
  'SELECT * FROM clients WHERE id = ?', params,
)
const client = computed(() => lignesClient.value[0] ?? null)

const { data: montres } = useQuery<Record<string, string | number | null>>(
  `SELECT m.id, m.marque, m.modele, m.reference, m.numero_serie,
          (SELECT count(*) FROM reparations r WHERE r.montre_id = m.id) AS nb_reparations
     FROM montres m WHERE m.client_id = ? ORDER BY m.marque`, params)

const { data: reparations } = useQuery<Record<string, string | number | null>>(
  `SELECT r.id, COALESCE(r.numero, '') AS numero, r.statut, substr(r.date_reception, 1, 10) AS recue_le,
          m.marque || ' ' || COALESCE(m.modele, '') AS montre, r.fin_garantie
     FROM reparations r LEFT JOIN montres m ON m.id = r.montre_id
    WHERE r.client_id = ? ORDER BY r.date_reception DESC`, params)

const { data: totaux } = useQuery<{ devise: string; total: number }>(
  `SELECT f.devise,
          SUM(f.total_ttc_centimes) - COALESCE((
            SELECT SUM(a.total_ttc_centimes) FROM avoirs a JOIN factures f2 ON f2.id = a.facture_id
             WHERE f2.client_id = ?1 AND f2.devise = f.devise AND a.statut = 'emis'), 0) AS total
     FROM factures f WHERE f.client_id = ?1 AND f.statut = 'emise' GROUP BY f.devise`, params)

const totalDepense = computed(() =>
  totaux.value.length ? totaux.value.map((x) => formaterMontant(x.total, x.devise)).join(' + ') : formaterMontant(0),
)

const edition = ref(false)
const nouvelleMontre = ref(false)
const confirmation = ref(false)
const confirme = ref(false)
const enCours = ref(false)

async function basculerConsentement() {
  if (!client.value) return
  const actuel = Number(client.value.consentement_relances ?? 0)
  await modifier('clients', props.id, { consentement_relances: actuel }, { consentement_relances: actuel ? 0 : 1 })
}

async function exporter() {
  if (!client.value) return
  await telechargerExport(props.id, String(client.value.nom), client.value.prenom as string | null)
  notifier('succes', t('clients.exportFait'))
}

async function anonymiser() {
  if (!navigator.onLine || horsLigneSimule.value) {
    notifier('erreur', t('clients.anonymiserEnLigne'))
    return
  }
  enCours.value = true
  try {
    await anonymiserClient(props.id)
    confirmation.value = false
    notifier('succes', t('clients.anonymise'))
    router.push('/clients')
  } catch (e) {
    notifier('erreur', t('clients.anonymiserEchec'), e instanceof Error ? e.message : undefined)
  } finally {
    enCours.value = false
  }
}

const colonnesMontres = computed(() => [
  { cle: 'marque', titre: t('montres.marque') }, { cle: 'modele', titre: t('montres.modele') },
  { cle: 'reference', titre: t('montres.reference') }, { cle: 'numero_serie', titre: t('montres.numeroSerie') },
  { cle: 'nb_reparations', titre: t('menu.reparations'), alignement: 'droite' as const },
])
const colonnesReparations = computed(() => [
  { cle: 'numero', titre: 'N°' }, { cle: 'statut', titre: t('reparations.statut') },
  { cle: 'montre', titre: t('montres.montre') }, { cle: 'recue_le', titre: t('reparations.recueLe') },
])
</script>

<template>
  <RouterLink to="/clients" class="retour"><ArrowLeft :size="18" />{{ t('menu.clients') }}</RouterLink>
  <p v-if="isLoading" class="aide">{{ t('commun.chargement') }}</p>
  <p v-else-if="!client" class="carte">{{ t('clients.introuvable') }}</p>
  <template v-else>
    <div class="entete">
      <h1>{{ [client.civilite, nomComplet({ prenom: client.prenom as string, nom: String(client.nom) })].filter(Boolean).join(' ') }}</h1>
      <Bouton variante="secondaire" @click="edition = true"><Pencil :size="18" aria-hidden="true" />{{ t('clients.modifier') }}</Bouton>
    </div>
    <p v-if="client.anonymise_le" class="carte">{{ t('clients.estAnonymise', { date: formaterDate(String(client.anonymise_le)) }) }}</p>

    <div class="grille">
      <section class="carte">
        <h2>{{ t('clients.coordonnees') }}</h2>
        <dl>
          <dt>{{ t('clients.telephone') }}</dt><dd><a v-if="client.telephone" :href="`tel:${client.telephone}`">{{ client.telephone }}</a></dd>
          <dt>{{ t('clients.email') }}</dt><dd><a v-if="client.email" :href="`mailto:${client.email}`">{{ client.email }}</a></dd>
          <dt>{{ t('clients.adresse') }}</dt>
          <dd>{{ [client.adresse, [client.code_postal, client.ville].filter(Boolean).join(' '), client.pays].filter(Boolean).join(', ') }}</dd>
          <dt>{{ t('clients.langue') }}</dt><dd>{{ client.langue }}</dd>
        </dl>
        <label class="case">
          <input type="checkbox" :checked="Number(client.consentement_relances) === 1" @change="basculerConsentement" />
          {{ t('clients.consentement') }}
        </label>
        <p v-if="client.notes" class="notes">{{ client.notes }}</p>
      </section>
      <section class="carte resume">
        <h2>{{ t('clients.totalDepense') }}</h2>
        <p class="total">{{ totalDepense }}</p>
        <p class="aide">{{ t('clients.resume', { montres: montres.length, reparations: reparations.length }) }}</p>
      </section>
    </div>

    <section class="carte bloc">
      <div class="entete">
        <h2>{{ t('menu.montres') }}</h2>
        <Bouton variante="secondaire" @click="nouvelleMontre = true"><Plus :size="18" aria-hidden="true" />{{ t('montres.nouvelle') }}</Bouton>
      </div>
      <TableauTriable :colonnes="colonnesMontres" :lignes="montres" @choisir="(m) => router.push(`/montres/${m.id}`)" />
    </section>

    <section class="carte bloc">
      <h2>{{ t('clients.historique') }}</h2>
      <TableauTriable :colonnes="colonnesReparations" :lignes="reparations" @choisir="(r) => router.push({ path: '/reparations', query: { id: String(r.id) } })">
        <template #cellule-numero="{ ligne }">
          <strong v-if="ligne.numero">{{ ligne.numero }}</strong><span v-else class="provisoire">{{ t('commun.provisoire') }}</span>
        </template>
        <template #cellule-statut="{ ligne }"><BadgeStatut :statut="String(ligne.statut)" /></template>
        <template #cellule-recue_le="{ ligne }">{{ formaterDate(String(ligne.recue_le ?? '')) }}</template>
      </TableauTriable>
    </section>

    <section v-if="role === 'proprietaire' && !client.anonymise_le" class="carte bloc rgpd">
      <h2>{{ t('clients.rgpdTitre') }}</h2>
      <p class="aide">{{ t('clients.rgpdTexte') }}</p>
      <div class="actions">
        <Bouton variante="secondaire" @click="exporter"><Download :size="18" aria-hidden="true" />{{ t('clients.exporter') }}</Bouton>
        <Bouton variante="danger" @click="confirme = false; confirmation = true"><ShieldAlert :size="18" aria-hidden="true" />{{ t('clients.anonymiser') }}</Bouton>
      </div>
    </section>

    <FormulaireClient v-model:ouverte="edition" :client="client" />
    <FormulaireMontre v-model:ouverte="nouvelleMontre" :client-id="id" @enregistre="(mid) => router.push(`/montres/${mid}`)" />
    <Modale v-model:ouverte="confirmation" :titre="t('clients.anonymiserTitre')">
      <p>{{ t('clients.anonymiserExplication') }}</p>
      <label class="case">
        <input v-model="confirme" type="checkbox" />
        {{ t('clients.anonymiserConfirmer', { nom: nomComplet({ prenom: client.prenom as string, nom: String(client.nom) }) }) }}
      </label>
      <template #pied>
        <Bouton variante="secondaire" @click="confirmation = false">{{ t('commun.annuler') }}</Bouton>
        <Bouton variante="danger" :desactive="!confirme || enCours" @click="anonymiser">{{ t('clients.anonymiser') }}</Bouton>
      </template>
    </Modale>
  </template>
</template>

<style scoped>
.retour { display: inline-flex; align-items: center; gap: 0.3rem; margin-bottom: 0.5rem; min-height: var(--tactile); }
.entete { display: flex; justify-content: space-between; align-items: center; gap: 1rem; flex-wrap: wrap; margin-bottom: 0.5rem; }
.grille { display: grid; grid-template-columns: 2fr 1fr; gap: 1rem; }
@media (max-width: 800px) { .grille { grid-template-columns: 1fr; } }
dl { display: grid; grid-template-columns: max-content 1fr; gap: 0.4rem 1rem; margin: 0 0 0.8rem; }
dt { color: var(--texte-doux); }
dd { margin: 0; }
.case { display: flex; align-items: center; gap: 0.6rem; min-height: var(--tactile); }
.case input { width: 22px; height: 22px; flex: none; }
.notes { white-space: pre-line; background: var(--surface-2); padding: 0.6rem 0.8rem; border-radius: var(--rayon); }
.total { font-size: 1.8rem; font-weight: 700; margin: 0.2rem 0; }
.bloc { margin-top: 1rem; }
.rgpd { border-color: var(--danger); }
.actions { display: flex; gap: 0.6rem; flex-wrap: wrap; }
.provisoire { background: #fff3cd; color: #7a5b00; padding: 0.1rem 0.6rem; border-radius: 999px; font-size: 0.9rem; }
</style>
