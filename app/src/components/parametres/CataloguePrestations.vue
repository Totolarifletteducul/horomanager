<script setup lang="ts">
// Paramètres > Prestations : le catalogue propre à l'atelier, proposé dans les
// devis et à la réception. Le propriétaire ajoute, modifie, désactive ou
// réactive ; une prestation n'est jamais supprimée (les anciens devis la citent).
import { useQuery } from '@powersync/vue'
import { computed, ref } from 'vue'
import Bouton from '../ui/Bouton.vue'
import { notifier } from '../../composables/notifications'
import { creer, modifier } from '../../donnees'
import { formaterMontant } from '../../format'
import { t } from '../../i18n'
import { lirePrestation, prestationsManquantes, type FormulairePrestation } from '../../prestations'

const props = defineProps<{ devise: string; proprio: boolean }>()

type Ligne = { id: string; libelle: string; description: string | null; prix_centimes: number; temps_minutes: number | null; garantie_mois: number | null; actif: number }
const { data } = useQuery<Ligne>('SELECT id, libelle, description, prix_centimes, temps_minutes, garantie_mois, actif FROM prestations ORDER BY actif DESC, libelle COLLATE NOCASE')
const lignes = computed(() => data.value ?? [])
const manquantes = computed(() => prestationsManquantes(lignes.value))

const VIDE: FormulairePrestation = { libelle: '', description: '', prix: '', temps: '', garantie: '' }
const formulaire = ref<FormulairePrestation>({ ...VIDE })
const enEdition = ref<string | null>(null)     // id modifié, ou 'nouvelle'
const occupe = ref(false)

function nouvelle() { formulaire.value = { ...VIDE }; enEdition.value = 'nouvelle' }
function editer(l: Ligne) {
  formulaire.value = { libelle: l.libelle, description: l.description ?? '', prix: (l.prix_centimes / 100).toFixed(2),
    temps: l.temps_minutes === null ? '' : String(l.temps_minutes), garantie: l.garantie_mois === null ? '' : String(l.garantie_mois) }
  enEdition.value = l.id
}
function annuler() { enEdition.value = null }

async function enregistrer() {
  const lu = lirePrestation(formulaire.value)
  if (!lu.ok) return notifier('erreur', t(`parametres.prestations.invalide.${lu.erreur}`))
  occupe.value = true
  try {
    if (enEdition.value === 'nouvelle') {
      await creer('prestations', { ...lu.valeur, actif: 1 })
      notifier('succes', t('parametres.prestations.ajoutee'))
    } else {
      const l = lignes.value.find((x) => x.id === enEdition.value)
      if (!l) return
      const n = await modifier('prestations', l.id,
        { libelle: l.libelle, description: l.description, prix_centimes: l.prix_centimes, temps_minutes: l.temps_minutes, garantie_mois: l.garantie_mois },
        { ...lu.valeur })
      notifier('succes', n ? t('reparations.enregistre') : t('reparations.rienAModifier'))
    }
    enEdition.value = null
  } finally { occupe.value = false }
}

async function basculer(l: Ligne) {
  await modifier('prestations', l.id, { actif: l.actif ? 1 : 0 }, { actif: l.actif ? 0 : 1 })
  notifier('succes', t(l.actif ? 'parametres.prestations.desactivee' : 'parametres.prestations.reactivee'))
}

async function ajouterCourantes() {
  const aAjouter = manquantes.value
  if (!aAjouter.length) return
  occupe.value = true
  try {
    for (const p of aAjouter) await creer('prestations', { ...p, description: p.description ?? null, actif: 1 })
    notifier('succes', t('parametres.prestations.courantesAjoutees', { n: aAjouter.length }))
  } finally { occupe.value = false }
}

const duree = (m: number | null) => (m === null ? '—' : m >= 60 ? `${Math.floor(m / 60)} h${m % 60 ? ` ${String(m % 60).padStart(2, '0')}` : ''}` : `${m} min`)
</script>

<template>
  <section class="carte">
    <h2>{{ t('parametres.prestations.titre') }}</h2>
    <p class="aide">{{ t('parametres.prestations.aide') }}</p>

    <p v-if="!lignes.length" class="aide">{{ t('parametres.prestations.vide') }}</p>
    <div v-else class="defile">
      <table class="liste">
        <thead>
          <tr>
            <th>{{ t('parametres.prestations.libelle') }}</th>
            <th class="nombre">{{ t('parametres.prestations.prix', { devise: props.devise }) }}</th>
            <th class="nombre">{{ t('parametres.prestations.temps') }}</th>
            <th class="nombre">{{ t('parametres.prestations.garantie') }}</th>
            <th v-if="proprio"></th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="l in lignes" :key="l.id" :class="{ inactive: !l.actif }">
            <td>
              {{ l.libelle }}
              <span v-if="!l.actif" class="etiquette">{{ t('parametres.prestations.inactive') }}</span>
              <div v-if="l.description" class="aide">{{ l.description }}</div>
            </td>
            <td class="nombre">{{ formaterMontant(l.prix_centimes, props.devise) }}</td>
            <td class="nombre">{{ duree(l.temps_minutes) }}</td>
            <td class="nombre">{{ l.garantie_mois === null ? '—' : t('parametres.prestations.mois', { n: l.garantie_mois }) }}</td>
            <td v-if="proprio" class="actions">
              <Bouton variante="discret" :desactive="occupe" @click="editer(l)">{{ t('commun.modifier') }}</Bouton>
              <Bouton variante="discret" :desactive="occupe" @click="basculer(l)">
                {{ l.actif ? t('parametres.prestations.desactiver') : t('parametres.prestations.reactiver') }}
              </Bouton>
            </td>
          </tr>
        </tbody>
      </table>
    </div>

    <form v-if="proprio && enEdition" class="formulaire" @submit.prevent="enregistrer">
      <h3>{{ enEdition === 'nouvelle' ? t('parametres.prestations.nouvelle') : t('parametres.prestations.modifier') }}</h3>
      <label class="champ">{{ t('parametres.prestations.libelle') }}<input v-model="formulaire.libelle" maxlength="200" required /></label>
      <label class="champ">{{ t('parametres.prestations.description') }}<input v-model="formulaire.description" maxlength="500" /></label>
      <div class="grille">
        <label class="champ">{{ t('parametres.prestations.prix', { devise: props.devise }) }}<input v-model="formulaire.prix" inputmode="decimal" placeholder="0.00" /></label>
        <label class="champ">{{ t('parametres.prestations.tempsMinutes') }}<input v-model="formulaire.temps" inputmode="numeric" /></label>
        <label class="champ">{{ t('parametres.prestations.garantieMois') }}<input v-model="formulaire.garantie" inputmode="numeric" /></label>
      </div>
      <div class="boutons">
        <Bouton type="submit" :desactive="occupe">{{ t('commun.enregistrer') }}</Bouton>
        <Bouton variante="secondaire" @click="annuler">{{ t('commun.annuler') }}</Bouton>
      </div>
    </form>

    <div v-if="proprio && !enEdition" class="boutons">
      <Bouton @click="nouvelle">{{ t('parametres.prestations.ajouter') }}</Bouton>
      <Bouton v-if="manquantes.length" variante="secondaire" :desactive="occupe" @click="ajouterCourantes">
        {{ t('parametres.prestations.courantes', { n: manquantes.length }) }}
      </Bouton>
    </div>
    <p v-if="!proprio" class="aide">{{ t('parametres.reserveProprio') }}</p>
  </section>
</template>

<style scoped>
.carte { display: flex; flex-direction: column; gap: 0.8rem; max-width: 820px; margin-top: 1rem; }
h2, h3 { margin: 0; }
.defile { overflow-x: auto; }
.liste { border-collapse: collapse; width: 100%; }
.liste th, .liste td { padding: 0.4rem 0.5rem; text-align: left; border-bottom: 1px solid var(--bord); vertical-align: top; }
.nombre { text-align: right !important; white-space: nowrap; }
.actions { white-space: nowrap; text-align: right; }
.inactive td { color: var(--texte-doux, #777); }
.etiquette { margin-left: 0.4rem; font-size: 0.8em; padding: 0.05rem 0.4rem; border: 1px solid var(--bord); border-radius: 999px; }
.formulaire { display: flex; flex-direction: column; gap: 0.7rem; padding: 0.8rem; border: 1px solid var(--bord); border-radius: var(--rayon); }
.grille { display: grid; grid-template-columns: repeat(auto-fill, minmax(180px, 1fr)); gap: 0.8rem; }
.champ { display: flex; flex-direction: column; gap: 0.3rem; font-weight: 550; }
input { min-height: var(--tactile); padding: 0.45rem 0.7rem; border: 1px solid var(--bord); border-radius: var(--rayon); background: var(--surface); font: inherit; font-weight: 400; }
.boutons { display: flex; gap: 0.5rem; flex-wrap: wrap; }
</style>
