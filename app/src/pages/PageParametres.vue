<script setup lang="ts">
// Paramètres de l'atelier : coordonnées, facturation, prestations, emails, infos données
// au client, tolérances des mesures. Modifiable par le propriétaire.
import { useQuery } from '@powersync/vue'
import { computed, ref, watch } from 'vue'
import CataloguePrestations from '../components/parametres/CataloguePrestations.vue'
import CoordonneesAtelier from '../components/parametres/CoordonneesAtelier.vue'
import Bouton from '../components/ui/Bouton.vue'
import { notifier } from '../composables/notifications'
import { modifier } from '../donnees'
import { choisirBlocPaiement, formaterIban, ibanValide, normaliserIban } from '../facturation'
import { lireMontant } from '../format'
import { t } from '../i18n'
import { INFOS_CLIENT, PROFILS_DEFAUT, infosClientDefaut, profilsAtelier, type InfoClient, type Tolerance } from '../mesures'
import { role } from '../session'

type Atelier = { id: string; nom: string; pays: string; devise: string; taux_tva: number; iban: string | null; numero_tva: string | null
  taux_horaire_centimes: number | null; delai_paiement_jours: number; validite_devis_jours: number; mentions_legales: string | null }
const { data } = useQuery<Atelier & { profils_tolerance: string | null; relances_actives: number; relances_jours: string; emails_statut: number; infos_client_defaut: string | null }>('SELECT id, nom, pays, devise, taux_tva, iban, numero_tva, taux_horaire_centimes, delai_paiement_jours, validite_devis_jours, mentions_legales, profils_tolerance, relances_actives, relances_jours, emails_statut, infos_client_defaut FROM ateliers LIMIT 1')
const a = computed(() => data.value[0] ?? null)
const proprio = computed(() => role.value === 'proprietaire')

const f = ref({ iban: '', numero_tva: '', taux_tva: '', taux_horaire: '', delai: '', validite: '', mentions: '' })
watch(a, (v) => {
  if (!v) return
  f.value = { iban: v.iban ? formaterIban(v.iban) : '', numero_tva: v.numero_tva ?? '', taux_tva: String(v.taux_tva),
    taux_horaire: v.taux_horaire_centimes === null ? '' : (v.taux_horaire_centimes / 100).toFixed(2),
    delai: String(v.delai_paiement_jours), validite: String(v.validite_devis_jours), mentions: v.mentions_legales ?? '' }
}, { immediate: true })

const erreurIban = computed(() => (f.value.iban.trim() && !ibanValide(f.value.iban) ? t('parametres.ibanInvalide') : ''))
const bloc = computed(() => (a.value ? choisirBlocPaiement(a.value.pays, a.value.devise, f.value.iban || null) : 'aucun'))

async function enregistrer() {
  const v = a.value
  if (!v || erreurIban.value) return
  const taux = Number(f.value.taux_tva.replace(',', '.'))
  const delai = Number(f.value.delai)
  const validite = Number(f.value.validite)
  const horaire = f.value.taux_horaire.trim() ? lireMontant(f.value.taux_horaire) : null
  if (!(taux >= 0 && taux < 50) || !(delai >= 0 && delai <= 120) || !(validite >= 1 && validite <= 365) || (f.value.taux_horaire.trim() && horaire === null)) {
    return notifier('erreur', t('parametres.valeursInvalides'))
  }
  const n = await modifier('ateliers', v.id,
    { iban: v.iban, numero_tva: v.numero_tva, taux_tva: v.taux_tva, taux_horaire_centimes: v.taux_horaire_centimes,
      delai_paiement_jours: v.delai_paiement_jours, validite_devis_jours: v.validite_devis_jours, mentions_legales: v.mentions_legales },
    { iban: f.value.iban.trim() ? normaliserIban(f.value.iban) : null, numero_tva: f.value.numero_tva.trim() || null, taux_tva: taux,
      taux_horaire_centimes: horaire, delai_paiement_jours: delai, validite_devis_jours: validite, mentions_legales: f.value.mentions.trim() || null })
  notifier('succes', n ? t('reparations.enregistre') : t('reparations.rienAModifier'))
}

// ----- Tolérances des mesures de réglage ----------------------------------
const CHAMPS_TOL: (keyof Tolerance)[] = ['moyenne_min', 'moyenne_max', 'ecart_max', 'marche_position_min', 'marche_position_max',
  'amplitude_min_plat', 'amplitude_min_pendu', 'chute_max', 'repere_max',
  'amplitude24_min_plat', 'amplitude24_min_pendu', 'variation_24h_max', 'reserve_min_pct']
const tol = ref<Record<string, Record<string, string>>>({})
watch(a, (v) => {
  const p = profilsAtelier(v?.profils_tolerance)
  tol.value = Object.fromEntries(Object.entries(p).map(([nom, x]) => [nom, Object.fromEntries(CHAMPS_TOL.map((c) => [c, String(x[c])]))]))
}, { immediate: true })
async function enregistrerTolerances() {
  const v = a.value
  if (!v) return
  const resultat: Record<string, Tolerance> = {}
  for (const [nom, champs] of Object.entries(tol.value)) {
    const x = Object.fromEntries(CHAMPS_TOL.map((c) => [c, Number(String(champs[c]).replace(',', '.'))])) as unknown as Tolerance
    if (CHAMPS_TOL.some((c) => !Number.isFinite(x[c])) || x.moyenne_min > x.moyenne_max || x.marche_position_min > x.marche_position_max
      || x.variation_24h_max < 0 || x.reserve_min_pct <= 0 || x.reserve_min_pct > 100) {
      return notifier('erreur', t('parametres.toleranceInvalide', { profil: nom }))
    }
    resultat[nom] = x
  }
  const n = await modifier('ateliers', v.id, { profils_tolerance: v.profils_tolerance }, { profils_tolerance: JSON.stringify(resultat) })
  notifier('succes', n ? t('reparations.enregistre') : t('reparations.rienAModifier'))
}
// ----- Emails aux clients ----------------------------------------------------------
const em = ref({ emails_statut: false, relances_actives: true, relances_jours: '7,30,90' })
watch(a, (v) => {
  if (v) em.value = { emails_statut: !!v.emails_statut, relances_actives: !!v.relances_actives, relances_jours: v.relances_jours ?? '7,30,90' }
}, { immediate: true })
async function enregistrerEmails() {
  const v = a.value
  if (!v) return
  const jours = em.value.relances_jours.split(',').map((x) => x.trim()).filter(Boolean)
  if (!jours.length || jours.length > 6 || jours.some((j) => !/^\d{1,3}$/.test(j))) return notifier('erreur', t('parametres.relancesInvalides'))
  const n = await modifier('ateliers', v.id,
    { emails_statut: v.emails_statut ? 1 : 0, relances_actives: v.relances_actives ? 1 : 0, relances_jours: v.relances_jours },
    { emails_statut: em.value.emails_statut ? 1 : 0, relances_actives: em.value.relances_actives ? 1 : 0,
      relances_jours: [...new Set(jours.map(Number))].sort((x, y) => x - y).join(',') })
  notifier('succes', n ? t('reparations.enregistre') : t('reparations.rienAModifier'))
}

// ----- Infos données au client (cochées d'office à la réception) ----------
const infos = ref<Record<InfoClient, boolean>>({ mesures: false, etancheite: false, reserve: false })
watch(a, (v) => { infos.value = infosClientDefaut(v?.infos_client_defaut) }, { immediate: true })
async function enregistrerInfos() {
  const v = a.value
  if (!v) return
  const n = await modifier('ateliers', v.id, { infos_client_defaut: v.infos_client_defaut }, { infos_client_defaut: JSON.stringify(infos.value) })
  notifier('succes', n ? t('reparations.enregistre') : t('reparations.rienAModifier'))
}

function reinitialiserTolerances() {
  tol.value = Object.fromEntries(Object.entries(PROFILS_DEFAUT).map(([nom, x]) => [nom, Object.fromEntries(CHAMPS_TOL.map((c) => [c, String(x[c])]))]))
}
</script>

<template>
  <h1>{{ t('menu.parametres') }}</h1>
  <CoordonneesAtelier :proprio="proprio" />

  <section v-if="a" class="carte">
    <h2>{{ t('parametres.facturation') }}</h2>
    <p class="aide">{{ a.nom }} · {{ a.pays }} · {{ a.devise }}</p>
    <fieldset :disabled="!proprio">
      <label class="champ">{{ t('parametres.iban') }}<input v-model="f.iban" autocomplete="off" placeholder="CH00 0000 0000 0000 0000 0" /></label>
      <p v-if="erreurIban" class="erreur">{{ erreurIban }}</p>
      <p v-else class="aide">{{ t(`parametres.bloc.${bloc}`) }}</p>
      <div class="grille">
        <label class="champ">{{ t('parametres.numeroTva') }}<input v-model="f.numero_tva" placeholder="CHE-123.456.789 TVA" /></label>
        <label class="champ">{{ t('parametres.tauxTva') }}<input v-model="f.taux_tva" inputmode="decimal" /></label>
        <label class="champ">{{ t('parametres.tauxHoraire', { devise: a.devise }) }}<input v-model="f.taux_horaire" inputmode="decimal" /></label>
        <label class="champ">{{ t('parametres.delaiPaiement') }}<input v-model="f.delai" inputmode="numeric" /></label>
        <label class="champ">{{ t('parametres.validiteDevis') }}<input v-model="f.validite" inputmode="numeric" /></label>
      </div>
      <label class="champ">{{ t('parametres.mentions') }}<textarea v-model="f.mentions" rows="3" :placeholder="t('parametres.mentionsAide')"></textarea></label>
    </fieldset>
    <Bouton v-if="proprio" @click="enregistrer">{{ t('commun.enregistrer') }}</Bouton>
    <p v-else class="aide">{{ t('parametres.reserveProprio') }}</p>
  </section>

  <CataloguePrestations v-if="a" :devise="a.devise" :proprio="proprio" />

  <section v-if="a" class="carte">
    <h2>{{ t('parametres.emails') }}</h2>
    <fieldset :disabled="!proprio">
      <label class="case"><input v-model="em.emails_statut" type="checkbox" />{{ t('parametres.emailsStatut') }}</label>
      <label class="case"><input v-model="em.relances_actives" type="checkbox" />{{ t('parametres.relancesActives') }}</label>
      <label class="champ">{{ t('parametres.relancesJours') }}<input v-model="em.relances_jours" placeholder="7, 30, 90" /></label>
      <p class="aide">{{ t('parametres.emailsAide') }}</p>
    </fieldset>
    <Bouton v-if="proprio" @click="enregistrerEmails">{{ t('commun.enregistrer') }}</Bouton>
  </section>

  <section v-if="a" class="carte">
    <h2>{{ t('parametres.infosClient.titre') }}</h2>
    <p class="aide">{{ t('parametres.infosClient.aide') }}</p>
    <fieldset :disabled="!proprio">
      <label v-for="i in INFOS_CLIENT" :key="i" class="case"><input v-model="infos[i]" type="checkbox" />{{ t(`mesures.infosClient.${i}`) }}</label>
    </fieldset>
    <Bouton v-if="proprio" @click="enregistrerInfos">{{ t('commun.enregistrer') }}</Bouton>
  </section>

  <section v-if="a" class="carte">
    <h2>{{ t('parametres.tolerances') }}</h2>
    <p class="aide">{{ t('parametres.tolerancesAide') }}</p>
    <div class="defile">
      <table class="tol">
        <thead><tr><th></th><th v-for="(_, nom) in tol" :key="nom">{{ t(`mesures.profils.${nom}`) }}</th></tr></thead>
        <tbody>
          <tr v-for="c in CHAMPS_TOL" :key="c">
            <th>{{ t(`parametres.tol.${c}`) }}</th>
            <td v-for="(champs, nom) in tol" :key="nom"><input v-model="champs[c]" inputmode="decimal" :disabled="!proprio" :aria-label="`${nom} ${c}`" /></td>
          </tr>
        </tbody>
      </table>
    </div>
    <div v-if="proprio" class="boutons">
      <Bouton variante="secondaire" @click="reinitialiserTolerances">{{ t('parametres.valeursParDefaut') }}</Bouton>
      <Bouton @click="enregistrerTolerances">{{ t('commun.enregistrer') }}</Bouton>
    </div>
  </section>
</template>

<style scoped>
.carte { display: flex; flex-direction: column; gap: 0.8rem; max-width: 820px; }
h2 { margin: 0; }
fieldset { border: 0; padding: 0; margin: 0; display: flex; flex-direction: column; gap: 0.8rem; }
.grille { display: grid; grid-template-columns: repeat(auto-fill, minmax(220px, 1fr)); gap: 0.8rem; }
.champ { display: flex; flex-direction: column; gap: 0.3rem; font-weight: 550; }
input, textarea { min-height: var(--tactile); padding: 0.45rem 0.7rem; border: 1px solid var(--bord); border-radius: var(--rayon); background: var(--surface); font: inherit; font-weight: 400; }
.carte + .carte { margin-top: 1rem; }
.defile { overflow-x: auto; }
.tol { border-collapse: collapse; }
.tol th, .tol td { padding: 0.25rem 0.4rem; text-align: left; }
.tol input { width: 6rem; text-align: right; }
.boutons { display: flex; gap: 0.5rem; }
.case { display: flex; gap: 0.6rem; align-items: center; min-height: var(--tactile); }
.case input { width: 22px; height: 22px; min-height: 0; }
</style>
