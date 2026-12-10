<script setup lang="ts">
// Paramètres > Coordonnées de l'atelier : affichées sur les bons, devis,
// factures et le suivi en ligne. L'email est aussi l'adresse de réponse des
// emails envoyés aux clients. Modifiable par le propriétaire.
import { useQuery } from '@powersync/vue'
import { computed, ref, watch } from 'vue'
import Bouton from '../ui/Bouton.vue'
import { emailValide } from '../../clients'
import { notifier } from '../../composables/notifications'
import { modifier } from '../../donnees'
import { t } from '../../i18n'

defineProps<{ proprio: boolean }>()

const CHAMPS = ['nom', 'adresse', 'code_postal', 'ville', 'telephone', 'email', 'site_web', 'horaires'] as const
type Champ = (typeof CHAMPS)[number]
type Ligne = { id: string } & Record<Champ, string | null>
const { data } = useQuery<Ligne>(`SELECT id, ${CHAMPS.join(', ')} FROM ateliers LIMIT 1`)
const a = computed(() => data.value[0] ?? null)

const f = ref<Record<Champ, string>>(Object.fromEntries(CHAMPS.map((c) => [c, ''])) as Record<Champ, string>)
watch(a, (v) => { if (v) f.value = Object.fromEntries(CHAMPS.map((c) => [c, v[c] ?? ''])) as Record<Champ, string> }, { immediate: true })
const erreurEmail = computed(() => (f.value.email.trim() && !emailValide(f.value.email.trim()) ? t('parametres.coordonnees.emailInvalide') : ''))

async function enregistrer() {
  const v = a.value
  if (!v || erreurEmail.value) return
  if (!f.value.nom.trim()) return notifier('erreur', t('parametres.coordonnees.nomRequis'))
  const avant = Object.fromEntries(CHAMPS.map((c) => [c, v[c]]))
  const apres = Object.fromEntries(CHAMPS.map((c) => [c, f.value[c].trim() || null]))
  apres.email = f.value.email.trim().toLowerCase() || null
  const n = await modifier('ateliers', v.id, avant, apres)
  notifier('succes', n ? t('reparations.enregistre') : t('reparations.rienAModifier'))
}
</script>

<template>
  <section v-if="a" class="carte">
    <h2>{{ t('parametres.coordonnees.titre') }}</h2>
    <p class="aide">{{ t('parametres.coordonnees.aide') }}</p>
    <fieldset :disabled="!proprio">
      <label class="champ">{{ t('parametres.coordonnees.nom') }}<input v-model="f.nom" maxlength="120" /></label>
      <label class="champ">{{ t('parametres.coordonnees.adresse') }}<input v-model="f.adresse" autocomplete="street-address" /></label>
      <div class="grille">
        <label class="champ">{{ t('parametres.coordonnees.codePostal') }}<input v-model="f.code_postal" autocomplete="postal-code" /></label>
        <label class="champ">{{ t('parametres.coordonnees.ville') }}<input v-model="f.ville" /></label>
        <label class="champ">{{ t('parametres.coordonnees.telephone') }}<input v-model="f.telephone" type="tel" /></label>
        <label class="champ">{{ t('parametres.coordonnees.email') }}<input v-model="f.email" type="email" placeholder="contact@…" /></label>
        <label class="champ">{{ t('parametres.coordonnees.siteWeb') }}<input v-model="f.site_web" placeholder="https://…" /></label>
      </div>
      <p v-if="erreurEmail" class="erreur">{{ erreurEmail }}</p>
      <p v-else class="aide">{{ t('parametres.coordonnees.emailAide') }}</p>
      <label class="champ">{{ t('parametres.coordonnees.horaires') }}<textarea v-model="f.horaires" rows="2" :placeholder="t('parametres.coordonnees.horairesAide')"></textarea></label>
    </fieldset>
    <div v-if="proprio"><Bouton @click="enregistrer">{{ t('commun.enregistrer') }}</Bouton></div>
  </section>
</template>

<style scoped>
.carte { display: flex; flex-direction: column; gap: 0.8rem; max-width: 820px; margin-top: 1rem; }
h2 { margin: 0; }
fieldset { border: none; padding: 0; margin: 0; display: flex; flex-direction: column; gap: 0.8rem; }
.grille { display: grid; grid-template-columns: repeat(auto-fill, minmax(220px, 1fr)); gap: 0.8rem; }
.champ { display: flex; flex-direction: column; gap: 0.3rem; font-weight: 550; }
input, textarea { min-height: var(--tactile); padding: 0.45rem 0.7rem; border: 1px solid var(--bord); border-radius: var(--rayon); background: var(--surface); font: inherit; font-weight: 400; }
.erreur { color: var(--danger); margin: 0; }
</style>
