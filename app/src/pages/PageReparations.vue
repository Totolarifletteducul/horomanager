<script setup lang="ts">
// Suivi des réparations : tableau par statut (glisser-déposer) ou liste filtrable.
import { useQuery } from '@powersync/vue'
import { Columns3, List, Plus } from '@lucide/vue'
import { computed, onUnmounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import BadgesAlertes from '../components/reparations/BadgesAlertes.vue'
import ModaleStatut from '../components/reparations/ModaleStatut.vue'
import BadgeStatut from '../components/ui/BadgeStatut.vue'
import Bouton from '../components/ui/Bouton.vue'
import TableauTriable from '../components/ui/TableauTriable.vue'
import { changerStatut } from '../actionsReparation'
import { notifier } from '../composables/notifications'
import { formaterDate } from '../format'
import { t } from '../i18n'
import { alertes, blocageStatut, type Alerte, COLONNES_SUIVI, STATUTS_TERMINES } from '../reparations'
import { SQL_REPARATIONS, type LigneReparation } from '../requetes'
import { role } from '../session'
import { libelleStatut, STATUTS, type Statut } from '../statuts'

const router = useRouter()
const ALERTES: Alerte[] = ['en_retard', 'bloquee', 'devis_sans_reponse', 'non_retiree']
const CLE_VUE = 'hm.reparations.vue'
function lireVue(): 'tableau' | 'liste' {
  try { return localStorage.getItem(CLE_VUE) === 'liste' ? 'liste' : 'tableau' } catch { return 'tableau' }
}
const vue = ref<'tableau' | 'liste'>(lireVue())
watch(vue, (v) => { try { localStorage.setItem(CLE_VUE, v) } catch { /* rien */ } })

const filtreStatut = ref<string>('actives')
const filtreHorloger = ref<string>('')
const filtreMarque = ref<string>('')
const route = useRoute()
const filtreAlerte = ref<string>(typeof route.query.alerte === 'string' ? route.query.alerte : '')
const texte = ref('')

const { data: lignes } = useQuery<LigneReparation & { controle_qualite: string | null }>(
  `SELECT x.*, r2.controle_qualite FROM (${SQL_REPARATIONS}) x JOIN reparations r2 ON r2.id = x.id ORDER BY x.date_promise IS NULL, x.date_promise`)
const { data: horlogers } = useQuery<{ id: string; nom_affiche: string }>(
  "SELECT id, nom_affiche FROM membres WHERE actif = 1 AND role IN ('horloger', 'proprietaire') ORDER BY nom_affiche")

const { data: reglages } = useQuery<{ delai: number | null }>('SELECT delai_alerte_jours AS delai FROM ateliers LIMIT 1')
const maintenant = ref(new Date())
const minuterie = setInterval(() => (maintenant.value = new Date()), 60_000)
onUnmounted(() => clearInterval(minuterie))

const enrichies = computed(() => lignes.value.map((l) => ({ ...l, alertes: alertes(l, maintenant.value, reglages.value[0]?.delai ?? 7) })))
const marques = computed(() => [...new Set(enrichies.value.map((l) => l.marque).filter(Boolean) as string[])].sort())

const filtrees = computed(() => {
  const q = texte.value.trim().toLowerCase()
  return enrichies.value.filter((l) => {
    const statut = vue.value === 'tableau' ? 'actives' : filtreStatut.value
    if (statut === 'actives' && STATUTS_TERMINES.includes(l.statut as Statut)) return false
    if (statut !== 'actives' && statut !== 'toutes' && l.statut !== statut) return false
    if (filtreHorloger.value === 'aucun' && l.horloger_id) return false
    if (filtreHorloger.value && filtreHorloger.value !== 'aucun' && l.horloger_id !== filtreHorloger.value) return false
    if (filtreMarque.value && l.marque !== filtreMarque.value) return false
    if (filtreAlerte.value && !l.alertes.includes(filtreAlerte.value as Alerte)) return false
    if (q && ![l.numero, l.client, l.marque, l.modele, l.numero_serie].some((v) => v?.toLowerCase().includes(q))) return false
    return true
  })
})

const parColonne = computed(() => {
  const groupes = Object.fromEntries(COLONNES_SUIVI.map((s) => [s, [] as typeof filtrees.value])) as Record<string, typeof filtrees.value>
  for (const l of filtrees.value) groupes[l.statut]?.push(l)
  return groupes
})

// ----- Glisser-déposer -------------------------------------------------
const peutDeplacer = computed(() => role.value !== 'comptoir')
const glissee = ref<string | null>(null)
const survol = ref<string | null>(null)
const modale = ref(false)
const cible = ref<Statut | null>(null)
const choisie = computed(() => enrichies.value.find((l) => l.id === glissee.value) ?? null)

function debutGlisser(e: DragEvent, id: string) {
  glissee.value = id
  e.dataTransfer?.setData('text/plain', id)
}

async function deposer(statut: Statut) {
  survol.value = null
  const r = choisie.value
  if (!r || r.statut === statut) return
  if (blocageStatut(statut, r.controle_qualite)) {
    cible.value = statut
    modale.value = true // le contrôle qualité se remplit dans la fenêtre
    return
  }
  await changerStatut(r.id, statut)
  notifier('succes', t('reparations.statutChange', { statut: libelleStatut(statut) }))
}

const colonnesListe = [
  { cle: 'numero', titre: t('reparations.numero') },
  { cle: 'client', titre: t('clients.client') },
  { cle: 'marque', titre: t('montres.montre') },
  { cle: 'statut', titre: t('reparations.statut') },
  { cle: 'horloger', titre: t('reception.horloger') },
  { cle: 'date_promise', titre: t('reception.datePromise') },
  { cle: 'alertes', titre: t('alertes.titre'), triable: false },
]
</script>

<template>
  <div class="entete">
    <h1>{{ t('menu.reparations') }}</h1>
    <div class="bascule" role="group" :aria-label="t('reparations.affichage')">
      <button :class="{ actif: vue === 'tableau' }" @click="vue = 'tableau'"><Columns3 :size="18" aria-hidden="true" />{{ t('reparations.vueTableau') }}</button>
      <button :class="{ actif: vue === 'liste' }" @click="vue = 'liste'"><List :size="18" aria-hidden="true" />{{ t('reparations.vueListe') }}</button>
    </div>
    <Bouton @click="router.push('/reparations/nouvelle')"><Plus :size="18" aria-hidden="true" />{{ t('reception.titre') }}</Bouton>
  </div>

  <div class="filtres">
    <input v-model="texte" type="search" :placeholder="t('reparations.filtrer')" />
    <select v-if="vue === 'liste'" v-model="filtreStatut">
      <option value="actives">{{ t('reparations.actives') }}</option>
      <option value="toutes">{{ t('reparations.toutes') }}</option>
      <option v-for="s in STATUTS" :key="s" :value="s">{{ libelleStatut(s) }}</option>
    </select>
    <select v-model="filtreHorloger">
      <option value="">{{ t('reparations.tousHorlogers') }}</option>
      <option value="aucun">{{ t('reparations.nonAttribuees') }}</option>
      <option v-for="h in horlogers" :key="h.id" :value="h.id">{{ h.nom_affiche }}</option>
    </select>
    <select v-model="filtreMarque">
      <option value="">{{ t('reparations.toutesMarques') }}</option>
      <option v-for="m in marques" :key="m" :value="m">{{ m }}</option>
    </select>
    <select v-model="filtreAlerte">
      <option value="">{{ t('alertes.toutes') }}</option>
      <option v-for="a in ALERTES" :key="a" :value="a">{{ t(`alertes.${a}`) }}</option>
    </select>
  </div>

  <div v-if="vue === 'tableau'" class="kanban">
    <section
      v-for="s in COLONNES_SUIVI" :key="s" class="colonne" :class="{ survol: survol === s }"
      @dragover.prevent="survol = s" @dragleave="survol = null" @drop.prevent="deposer(s)"
    >
      <h2><BadgeStatut :statut="s" /><span class="nombre">{{ parColonne[s].length }}</span></h2>
      <article
        v-for="r in parColonne[s]" :key="r.id" class="fiche" :class="{ urgente: r.priorite === 'urgente' }"
        :draggable="peutDeplacer" tabindex="0"
        @dragstart="debutGlisser($event, r.id)" @click="router.push(`/reparations/${r.id}`)" @keydown.enter="router.push(`/reparations/${r.id}`)"
      >
        <div class="haut"><strong>{{ r.numero ?? t('commun.provisoire') }}</strong><small v-if="r.date_promise">{{ formaterDate(r.date_promise) }}</small></div>
        <div>{{ r.marque }} {{ r.modele }}</div>
        <small class="client">{{ r.client }}<template v-if="r.horloger"> · {{ r.horloger }}</template></small>
        <BadgesAlertes :alertes="r.alertes" />
      </article>
    </section>
  </div>

  <TableauTriable v-else :colonnes="colonnesListe" :lignes="filtrees" @choisir="(l) => router.push(`/reparations/${l.id}`)">
    <template #cellule-numero="{ ligne }">{{ ligne.numero ?? t('commun.provisoire') }}</template>
    <template #cellule-marque="{ ligne }">{{ ligne.marque }} {{ ligne.modele }}</template>
    <template #cellule-statut="{ ligne }"><BadgeStatut :statut="ligne.statut" /></template>
    <template #cellule-date_promise="{ ligne }">{{ ligne.date_promise ? formaterDate(ligne.date_promise) : '—' }}</template>
    <template #cellule-alertes="{ ligne }"><BadgesAlertes :alertes="ligne.alertes" /></template>
  </TableauTriable>

  <ModaleStatut v-if="choisie" v-model:ouverte="modale" :reparation-id="choisie.id" :statut-actuel="choisie.statut" :controle="choisie.controle_qualite" :cible="cible" />
</template>

<style scoped>
.entete { display: flex; flex-wrap: wrap; align-items: center; gap: 1rem; margin-bottom: 1rem; }
.entete h1 { margin: 0; margin-right: auto; }
.bascule { display: flex; border: 1px solid var(--bord); border-radius: var(--rayon); overflow: hidden; }
.bascule button { display: flex; align-items: center; gap: 0.4rem; min-height: var(--tactile); padding: 0 0.9rem; border: 0; background: var(--surface); color: var(--texte); cursor: pointer; }
.bascule button.actif { background: var(--accent); color: var(--sur-accent, #fff); }
.filtres { display: flex; flex-wrap: wrap; gap: 0.6rem; margin-bottom: 1rem; align-items: center; }
.filtres input[type='search'], .filtres select { min-height: var(--tactile); padding: 0.4rem 0.7rem; border: 1px solid var(--bord); border-radius: var(--rayon); background: var(--surface); }
.filtres input[type='search'] { min-width: 16rem; }
.case { display: flex; align-items: center; gap: 0.5rem; min-height: var(--tactile); }
.case input { width: 22px; height: 22px; }
.kanban { display: grid; grid-auto-flow: column; grid-auto-columns: minmax(230px, 1fr); gap: 0.75rem; overflow-x: auto; padding-bottom: 1rem; }
.colonne { display: flex; flex-direction: column; gap: 0.5rem; min-height: 60vh; padding: 0.6rem; border-radius: var(--rayon); background: var(--surface-2, rgba(127,127,127,0.08)); border: 2px dashed transparent; }
.colonne.survol { border-color: var(--accent); }
.colonne h2 { display: flex; justify-content: space-between; align-items: center; margin: 0 0 0.3rem; font-size: 1rem; }
.nombre { font-variant-numeric: tabular-nums; opacity: 0.7; }
.fiche { display: flex; flex-direction: column; gap: 0.25rem; padding: 0.6rem 0.7rem; border: 1px solid var(--bord); border-radius: var(--rayon); background: var(--surface); cursor: pointer; }
.fiche.urgente { border-left: 4px solid var(--erreur, #c0392b); }
.fiche:focus-visible { outline: 3px solid var(--accent); }
.haut { display: flex; justify-content: space-between; gap: 0.5rem; }
.client { opacity: 0.75; }
</style>
