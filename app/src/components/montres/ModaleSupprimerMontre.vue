<script setup lang="ts">
// Supprimer une montre saisie par erreur (aucune réparation ; propriétaire seulement).
import { ref } from 'vue'
import { supprimerMontre } from '../../actionsMontres'
import { notifier } from '../../composables/notifications'
import { t } from '../../i18n'
import Bouton from '../ui/Bouton.vue'
import Modale from '../ui/Modale.vue'

const ouverte = defineModel<boolean>('ouverte', { default: false })
const props = defineProps<{ montreId: string; libelle: string }>()
const emit = defineEmits<{ supprimee: [] }>()
const occupe = ref(false)

async function valider() {
  occupe.value = true
  try {
    if (!(await supprimerMontre(props.montreId))) return notifier('erreur', t('montres.supprimer.impossible'))
    notifier('succes', t('montres.supprimer.fait'))
    ouverte.value = false
    emit('supprimee')
  } finally { occupe.value = false }
}
</script>

<template>
  <Modale v-model:ouverte="ouverte" :titre="t('montres.supprimer.titre')">
    <p>{{ t('montres.supprimer.confirmer', { montre: libelle }) }}</p>
    <template #pied>
      <Bouton variante="secondaire" @click="ouverte = false">{{ t('commun.annuler') }}</Bouton>
      <Bouton variante="danger" :desactive="occupe" @click="valider">{{ t('montres.supprimer.bouton') }}</Bouton>
    </template>
  </Modale>
</template>
