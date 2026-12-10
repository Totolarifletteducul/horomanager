<script setup lang="ts">
// Changer le statut d'une réparation, avec commentaire facultatif.
// Vers « prête » ou « rendue » : le contrôle qualité doit être validé ici.
import { computed, ref, watch } from 'vue'
import { changerStatut, enregistrerControle } from '../../actionsReparation'
import { notifier } from '../../composables/notifications'
import { t } from '../../i18n'
import { blocageStatut } from '../../reparations'
import { libelleStatut, STATUTS, type Statut } from '../../statuts'
import Bouton from '../ui/Bouton.vue'
import Modale from '../ui/Modale.vue'
import ControleQualite from './ControleQualite.vue'

const ouverte = defineModel<boolean>('ouverte', { default: false })
const props = defineProps<{ reparationId: string; statutActuel: string; controle: string | null; cible?: Statut | null }>()

const nouveau = ref<Statut>('diagnostic')
const commentaire = ref('')
const refControle = ref<InstanceType<typeof ControleQualite> | null>(null)

watch(ouverte, (v) => {
  if (!v) return
  commentaire.value = ''
  nouveau.value = props.cible ?? (STATUTS[Math.min(STATUTS.indexOf(props.statutActuel as Statut) + 1, STATUTS.length - 1)])
})

const controleNecessaire = computed(() => blocageStatut(nouveau.value, props.controle) === 'controle_requis')

async function valider() {
  if (controleNecessaire.value) {
    const c = refControle.value
    if (!c?.complet) {
      notifier('erreur', t('controle.incomplet'))
      return
    }
    await enregistrerControle(props.reparationId, { ...c.points }, c.note, { ...c.raisons })
  }
  await changerStatut(props.reparationId, nouveau.value, commentaire.value)
  notifier('succes', t('reparations.statutChange', { statut: libelleStatut(nouveau.value) }))
  ouverte.value = false
}

</script>

<template>
  <Modale v-model:ouverte="ouverte" :titre="t('reparations.changerStatut')">
    <div class="corps">
      <label class="champ">{{ t('reparations.nouveauStatut') }}
        <select v-model="nouveau">
          <option v-for="s in STATUTS" :key="s" :value="s" :disabled="s === statutActuel">{{ libelleStatut(s) }}</option>
        </select>
      </label>
      <ControleQualite v-if="controleNecessaire" ref="refControle" :actuel="controle" />
      <label class="champ">{{ t('reparations.commentaire') }}
        <input v-model="commentaire" :placeholder="t('reparations.commentaireAide')" />
      </label>
    </div>
    <template #pied>
      <Bouton variante="secondaire" @click="ouverte = false">{{ t('commun.annuler') }}</Bouton>
      <Bouton @click="valider">{{ t('commun.enregistrer') }}</Bouton>
    </template>
  </Modale>
</template>

<style scoped>
.corps { display: flex; flex-direction: column; gap: 0.9rem; }
.champ { display: flex; flex-direction: column; gap: 0.3rem; font-weight: 550; }
select, input { min-height: var(--tactile); padding: 0.45rem 0.7rem; border: 1px solid var(--bord); border-radius: var(--rayon); background: var(--surface); font-weight: 400; }
</style>
