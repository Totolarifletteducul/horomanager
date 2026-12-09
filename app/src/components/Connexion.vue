<script setup lang="ts">
import { ref } from 'vue'
import { choisirAtelier, seConnecter, type SessionLocale } from '../api'

const emit = defineEmits<{ connecte: [session: SessionLocale] }>()

const email = ref('')
const motDePasse = ref('')
const erreur = ref('')
const enCours = ref(false)
const choix = ref<{ jeton: string; ateliers: { id: string; nom: string; role: string }[] } | null>(null)

async function valider() {
  erreur.value = ''
  enCours.value = true
  try {
    const resultat = await seConnecter(email.value.trim(), motDePasse.value)
    if (resultat.type === 'choix') {
      choix.value = { jeton: resultat.jeton_choix, ateliers: resultat.ateliers }
    } else {
      emit('connecte', resultat.session)
    }
  } catch (e) {
    erreur.value = e instanceof Error ? e.message : 'Connexion impossible.'
  } finally {
    enCours.value = false
  }
}

async function choisir(atelierId: string) {
  if (!choix.value) return
  try {
    emit('connecte', await choisirAtelier(choix.value.jeton, atelierId))
  } catch (e) {
    erreur.value = e instanceof Error ? e.message : 'Choix impossible.'
  }
}
</script>

<template>
  <main class="page etroite">
    <h1>HoroManager Pro</h1>

    <form v-if="!choix" class="carte" @submit.prevent="valider">
      <label>Email <input v-model="email" type="email" autocomplete="username" required /></label>
      <label>
        Mot de passe
        <input v-model="motDePasse" type="password" autocomplete="current-password" required />
      </label>
      <button type="submit" :disabled="enCours">{{ enCours ? 'Connexion…' : 'Se connecter' }}</button>
      <p class="aide">Comptes de démo : proprio@demo.local, horloger@demo.local, comptoir@demo.local (Genève), annecy@demo.local (Annecy) — mot de passe demo1234</p>
    </form>

    <div v-else class="carte">
      <p>Dans quel atelier travaillez-vous ?</p>
      <button v-for="a in choix.ateliers" :key="a.id" class="large" @click="choisir(a.id)">
        {{ a.nom }} <small>({{ a.role }})</small>
      </button>
    </div>

    <p v-if="erreur" class="erreur">{{ erreur }}</p>
  </main>
</template>
