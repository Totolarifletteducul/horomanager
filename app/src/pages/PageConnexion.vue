<script setup lang="ts">
import { ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { choisirAtelier, seConnecter, type SessionLocale } from '../api'
import Bouton from '../components/ui/Bouton.vue'
import Champ from '../components/ui/Champ.vue'
import { t } from '../i18n'
import { ouvrirSession } from '../session'

const router = useRouter()
const route = useRoute()

const email = ref('')
const motDePasse = ref('')
const erreur = ref('')
const enCours = ref(false)
const choix = ref<{ jeton: string; ateliers: { id: string; nom: string; role: string }[] } | null>(null)

async function entrer(session: SessionLocale) {
  await ouvrirSession(session)
  const suite = typeof route.query.suite === 'string' && route.query.suite.startsWith('/') ? route.query.suite : '/'
  router.replace(suite)
}

async function valider() {
  erreur.value = ''
  enCours.value = true
  try {
    const resultat = await seConnecter(email.value.trim(), motDePasse.value)
    if (resultat.type === 'choix') choix.value = { jeton: resultat.jeton_choix, ateliers: resultat.ateliers }
    else await entrer(resultat.session)
  } catch (e) {
    erreur.value = e instanceof Error ? e.message : t('connexion.erreur')
  } finally {
    enCours.value = false
  }
}

async function choisir(atelierId: string) {
  if (!choix.value) return
  try {
    await entrer(await choisirAtelier(choix.value.jeton, atelierId))
  } catch (e) {
    erreur.value = e instanceof Error ? e.message : t('connexion.erreur')
  }
}
</script>

<template>
  <main class="page">
    <h1>{{ t('app.nom') }}</h1>
    <form v-if="!choix" class="carte formulaire" @submit.prevent="valider">
      <h2>{{ t('connexion.titre') }}</h2>
      <Champ v-model="email" :libelle="t('connexion.email')" type="email" autocomplete="username" requis />
      <Champ v-model="motDePasse" :libelle="t('connexion.motDePasse')" type="password" autocomplete="current-password" requis />
      <Bouton type="submit" large :desactive="enCours">{{ enCours ? t('connexion.enCours') : t('connexion.seConnecter') }}</Bouton>
      <p class="aide">{{ t('connexion.comptesDemo') }}</p>
    </form>
    <div v-else class="carte formulaire">
      <h2>{{ t('connexion.choixAtelier') }}</h2>
      <Bouton v-for="a in choix.ateliers" :key="a.id" variante="secondaire" large @click="choisir(a.id)">
        {{ a.nom }} ({{ t(`roles.${a.role}`) }})
      </Bouton>
    </div>
    <p v-if="erreur" class="erreur" role="alert">{{ erreur }}</p>
  </main>
</template>

<style scoped>
.page { max-width: 460px; margin: 10vh auto; padding: 0 1.25rem; }
.formulaire { display: flex; flex-direction: column; gap: 1rem; }
</style>
