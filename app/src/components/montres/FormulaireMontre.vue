<script setup lang="ts">
// Création / modification d'une montre. Marque : liste + saisie libre.
// Avertit si une montre avec le même n° de série existe déjà (elle revient !).
import { useQuery } from '@powersync/vue'
import { computed, reactive, ref, watch } from 'vue'
import { normaliserSerie } from '../../clients'
import { notifier } from '../../composables/notifications'
import { creer, modifier } from '../../donnees'
import { t } from '../../i18n'
import { MARQUES_COURANTES } from '../../marques'
import ChoixClient from '../clients/ChoixClient.vue'
import Bouton from '../ui/Bouton.vue'
import Champ from '../ui/Champ.vue'
import Modale from '../ui/Modale.vue'

interface MontreFormulaire {
  client_id: string | null; marque: string; modele: string; reference: string
  numero_serie: string; calibre: string; annee: string; notes: string
}

const ouverte = defineModel<boolean>('ouverte', { default: false })
const props = defineProps<{
  montre?: (Record<string, string | number | null> & { id: string }) | null
  clientId?: string | null
}>()
const emit = defineEmits<{ enregistre: [id: string]; ouvrirExistante: [id: string] }>()

const vide = (): MontreFormulaire => ({
  client_id: null, marque: '', modele: '', reference: '', numero_serie: '', calibre: '', annee: '', notes: '',
})
const f = reactive<MontreFormulaire>(vide())
const tente = ref(false)

watch(ouverte, (v) => {
  if (!v) return
  tente.value = false
  Object.assign(f, vide())
  if (props.montre) {
    for (const cle of Object.keys(f) as (keyof MontreFormulaire)[]) {
      const valeur = props.montre[cle]
      ;(f as Record<string, unknown>)[cle] = valeur === null || valeur === undefined ? (cle === 'client_id' ? null : '') : String(valeur)
    }
  } else if (props.clientId) {
    f.client_id = props.clientId
  }
})

const { data: marquesConnues } = useQuery<{ marque: string }>('SELECT DISTINCT marque FROM montres ORDER BY marque')
const marques = computed(() =>
  [...new Set([...MARQUES_COURANTES, ...marquesConnues.value.map((m) => m.marque)])].sort((a, b) => a.localeCompare(b, 'fr')),
)

const { data: series } = useQuery<{ id: string; numero_serie: string; marque: string; modele: string | null }>(
  "SELECT id, numero_serie, marque, modele FROM montres WHERE numero_serie IS NOT NULL AND numero_serie <> ''",
)
const memeSerie = computed(() => {
  const s = normaliserSerie(f.numero_serie)
  if (s.length < 3) return null
  return series.value.find((m) => m.id !== props.montre?.id && normaliserSerie(m.numero_serie) === s) ?? null
})

const erreurs = computed(() => ({
  client: tente.value && !f.client_id ? t('montres.erreurClient') : '',
  marque: tente.value && !f.marque.trim() ? t('montres.erreurMarque') : '',
  annee: f.annee && !/^(1[7-9]\d\d|20\d\d|2100)$/.test(f.annee.trim()) ? t('montres.erreurAnnee') : '',
}))

async function enregistrer() {
  tente.value = true
  if (!f.client_id || !f.marque.trim() || erreurs.value.annee) return
  const valeurs = {
    client_id: f.client_id, marque: f.marque.trim(), modele: f.modele.trim() || null,
    reference: f.reference.trim() || null, numero_serie: f.numero_serie.trim() || null,
    calibre: f.calibre.trim() || null, annee: f.annee.trim() ? Number(f.annee) : null, notes: f.notes.trim() || null,
  }
  let id: string
  if (props.montre) {
    id = props.montre.id
    await modifier('montres', id, props.montre, valeurs)
    notifier('succes', t('montres.modifiee'))
  } else {
    id = await creer('montres', valeurs)
    notifier('succes', t('montres.creee'), `${valeurs.marque} ${valeurs.modele ?? ''}`)
  }
  ouverte.value = false
  emit('enregistre', id)
}
</script>

<template>
  <Modale v-model:ouverte="ouverte" :titre="montre ? t('montres.modifier') : t('montres.nouvelle')" large>
    <form class="grille" @submit.prevent="enregistrer">
      <!-- En modification, le propriétaire ne se change pas ici : bouton « Changer de propriétaire » de la fiche -->
      <ChoixClient v-if="!montre" v-model="f.client_id" :libelle="t('montres.proprietaire')" />
      <p v-else class="aide">{{ t('montres.deplacer.ailleurs') }}</p>
      <p v-if="erreurs.client" class="erreur">{{ erreurs.client }}</p>
      <div class="ligne2">
        <div class="champ">
          <label for="marque">{{ t('montres.marque') }} *</label>
          <input id="marque" v-model="f.marque" list="liste-marques" autocomplete="off" :aria-invalid="erreurs.marque ? 'true' : undefined" />
          <datalist id="liste-marques"><option v-for="m in marques" :key="m" :value="m" /></datalist>
          <p v-if="erreurs.marque" class="erreur">{{ erreurs.marque }}</p>
        </div>
        <Champ v-model="f.modele" :libelle="t('montres.modele')" autocomplete="off" />
      </div>
      <div class="ligne2">
        <Champ v-model="f.reference" :libelle="t('montres.reference')" autocomplete="off" />
        <Champ v-model="f.numero_serie" :libelle="t('montres.numeroSerie')" autocomplete="off" />
      </div>
      <div v-if="memeSerie" class="alerte" role="alert">
        <span>{{ t('montres.serieExiste', { montre: `${memeSerie.marque} ${memeSerie.modele ?? ''}` }) }}</span>
        <Bouton variante="secondaire" @click="ouverte = false; emit('ouvrirExistante', memeSerie.id)">{{ t('montres.ouvrirFiche') }}</Bouton>
      </div>
      <div class="ligne2">
        <Champ v-model="f.calibre" :libelle="t('montres.calibre')" autocomplete="off" />
        <Champ v-model="f.annee" :libelle="t('montres.annee')" :erreur="erreurs.annee" autocomplete="off" />
      </div>
      <label class="champ">{{ t('clients.notes') }}<textarea v-model="f.notes" rows="3"></textarea></label>
      <div class="pied">
        <Bouton variante="secondaire" @click="ouverte = false">{{ t('commun.annuler') }}</Bouton>
        <Bouton type="submit">{{ t('commun.enregistrer') }}</Bouton>
      </div>
    </form>
  </Modale>
</template>

<style scoped>
.grille { display: flex; flex-direction: column; gap: 0.9rem; }
.ligne2 { display: grid; grid-template-columns: 1fr 1fr; gap: 0.9rem; align-items: start; }
@media (max-width: 640px) { .ligne2 { grid-template-columns: 1fr; } }
.champ { display: flex; flex-direction: column; gap: 0.3rem; font-weight: 550; }
input, textarea {
  min-height: var(--tactile); padding: 0.5rem 0.75rem; border: 1px solid var(--bord);
  border-radius: var(--rayon); background: var(--surface); font-weight: 400;
}
input[aria-invalid='true'] { border-color: var(--danger); }
.champ p { margin: 0; font-weight: 400; }
.alerte {
  display: flex; justify-content: space-between; align-items: center; gap: 0.75rem; flex-wrap: wrap;
  background: var(--accent-doux); border: 1px solid var(--alerte); border-radius: var(--rayon); padding: 0.75rem 0.9rem;
}
.pied { display: flex; justify-content: flex-end; gap: 0.6rem; }
</style>
