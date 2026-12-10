<script setup lang="ts">
// Grille de saisie d'un moment (avant ou après) et d'une heure (0 h ou 24 h) :
// 6 positions × marche,
// amplitude, défaut de repère. Tab passe à la case suivante (ligne par ligne) ;
// chaque case s'enregistre en quittant la case.
import { computed, ref, watch } from 'vue'
import { enregistrerMesure } from '../../actionsMesures'
import { notifier } from '../../composables/notifications'
import { t } from '../../i18n'
import { lireValeur, POSITIONS, synthese, valeurValide, verdictCase, verdicts, type Grille, type Heure, type Moment, type Position, type Tolerance } from '../../mesures'

// tolerance : déjà adaptée à l'heure (toleranceHeure) par l'onglet Mesures
const props = defineProps<{ reparationId: string; moment: Moment; heure?: Heure; grille: Grille; tolerance: Tolerance; lectureSeule?: boolean }>()
type Champ = 'marche' | 'amplitude' | 'repere'
const CHAMPS: Champ[] = ['marche', 'amplitude', 'repere']

// Texte des cases (la saisie en cours n'est pas écrasée par la synchro)
const textes = ref<Record<string, string>>({})
const enSaisie = ref<string | null>(null)
const format = (champ: Champ, v: number | null) => (v === null ? '' : champ === 'marche' && v > 0 ? `+${v}` : String(v))
watch(() => props.grille, (g) => {
  for (const p of POSITIONS) for (const c of CHAMPS) {
    const k = `${p}-${c}`
    if (enSaisie.value !== k) textes.value[k] = format(c, g[p][c])
  }
}, { immediate: true, deep: true })

async function valider(p: Position, c: Champ) {
  enSaisie.value = null
  const k = `${p}-${c}`
  const v = lireValeur(textes.value[k] ?? '')
  if (!valeurValide(c, v)) {
    notifier('erreur', t(`mesures.invalide.${c}`))
    textes.value[k] = format(c, props.grille[p][c])
    return
  }
  if (v === props.grille[p][c]) return
  await enregistrerMesure(props.reparationId, props.moment, p, { [c]: v }, undefined, props.heure ?? 0)
}

const s = computed(() => synthese(props.grille))
const v = computed(() => verdicts(s.value, props.tolerance))
const classe = (p: Position, c: Champ) => {
  const verdict = verdictCase(c, lireValeur(textes.value[`${p}-${c}`] ?? '') as number | null, p, props.tolerance)
  return verdict ? `v-${verdict}` : ''
}
const signe = (x: number | null) => (x === null ? '—' : x > 0 ? `+${x}` : String(x))
</script>

<template>
  <div class="grille-mesures">
    <table>
      <thead>
        <tr><th>{{ t('mesures.position') }}</th><th>{{ t('mesures.marche') }}</th><th>{{ t('mesures.amplitude') }}</th><th>{{ t('mesures.repere') }}</th></tr>
      </thead>
      <tbody>
        <tr v-for="p in POSITIONS" :key="p">
          <th scope="row" :title="t(`mesures.positions.${p}`)">{{ p }}</th>
          <td v-for="c in CHAMPS" :key="c">
            <input v-model="textes[`${p}-${c}`]" :class="classe(p, c)" :readonly="lectureSeule" inputmode="decimal"
              :aria-label="`${p} ${t(`mesures.${c}`)} ${t(`mesures.moments.${moment}`)} ${heure ?? 0} h`"
              @focus="enSaisie = `${p}-${c}`" @change="valider(p, c)" @blur="enSaisie = null" />
          </td>
        </tr>
      </tbody>
    </table>
    <dl class="synthese">
      <dt>{{ t('mesures.marcheMoyenne') }}</dt><dd :class="v.marcheMoyenne ? `v-${v.marcheMoyenne}` : ''">{{ signe(s.marcheMoyenne) }} s/j</dd>
      <dt>{{ t('mesures.ecartMax') }}</dt><dd :class="v.ecartMax ? `v-${v.ecartMax}` : ''">{{ s.ecartMax ?? '—' }} s/j</dd>
      <dt>{{ t('mesures.amplitudePlat') }}</dt><dd :class="v.amplitudePlat ? `v-${v.amplitudePlat}` : ''">{{ s.amplitudePlat ?? '—' }}°</dd>
      <dt>{{ t('mesures.amplitudePendu') }}</dt><dd :class="v.amplitudePendu ? `v-${v.amplitudePendu}` : ''">{{ s.amplitudePendu ?? '—' }}°</dd>
      <dt>{{ t('mesures.chute') }}</dt><dd :class="v.chuteAmplitude ? `v-${v.chuteAmplitude}` : ''">{{ s.chuteAmplitude ?? '—' }}°</dd>
      <dt>{{ t('mesures.repereMax') }}</dt><dd :class="v.repereMax ? `v-${v.repereMax}` : ''">{{ s.repereMax ?? '—' }} ms</dd>
    </dl>
  </div>
</template>

<style scoped>
.grille-mesures { display: flex; flex-direction: column; gap: 0.6rem; }
table { border-collapse: collapse; }
th, td { padding: 0.2rem 0.3rem; text-align: center; }
thead th { font-size: 0.8rem; opacity: 0.75; font-weight: 600; }
tbody th { font-weight: 700; width: 3rem; }
input { width: 5.5rem; min-height: 44px; padding: 0.3rem 0.5rem; text-align: right; font-size: 1.05rem; font-variant-numeric: tabular-nums;
  border: 2px solid var(--bord); border-radius: var(--rayon); background: var(--surface); color: var(--texte); }
input:focus { outline: none; border-color: var(--accent); }
.v-ok { border-color: var(--succes); color: var(--succes); font-weight: 650; }
.v-hors { border-color: var(--erreur, #c0392b); color: var(--erreur, #c0392b); font-weight: 650; }
.synthese { display: grid; grid-template-columns: auto auto; gap: 0.2rem 1rem; margin: 0; font-size: 0.95rem; }
.synthese dd { margin: 0; text-align: right; font-variant-numeric: tabular-nums; border: 0; }
</style>
