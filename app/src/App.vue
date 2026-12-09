<script setup lang="ts">
import { onMounted, ref } from 'vue'

// Page de vérification de l'étape A1 : l'interface tourne, et elle joint l'API et la base.
const api = ref<'attente' | 'ok' | 'erreur'>('attente')
const base = ref<'attente' | 'ok' | 'erreur'>('attente')

onMounted(async () => {
  try {
    const reponse = await fetch('/api/health')
    const etat = await reponse.json()
    api.value = 'ok'
    base.value = etat.base === 'ok' ? 'ok' : 'erreur'
  } catch {
    api.value = 'erreur'
    base.value = 'erreur'
  }
})

const libelle = { attente: 'vérification…', ok: 'OK', erreur: 'ne répond pas' }
</script>

<template>
  <main class="page">
    <h1>HoroManager Pro — OK</h1>
    <p>L'interface fonctionne.</p>
    <ul>
      <li :class="api">API : {{ libelle[api] }}</li>
      <li :class="base">Base de données : {{ libelle[base] }}</li>
    </ul>
    <p v-if="api === 'erreur'" class="aide">
      L'API ne répond pas : vérifiez que Docker tourne (<code>docker compose ps</code>).
    </p>
  </main>
</template>

<style>
body {
  margin: 0;
  font-family: system-ui, -apple-system, 'Segoe UI', sans-serif;
  font-size: 16px;
  background: #f6f5f2;
  color: #1d1d1b;
}
.page { max-width: 560px; margin: 64px auto; padding: 0 24px; }
h1 { font-size: 28px; margin-bottom: 8px; }
ul { list-style: none; padding: 0; }
li { padding: 10px 14px; margin: 8px 0; border-radius: 8px; background: #fff; border: 1px solid #ddd; }
li.ok { border-color: #2e7d32; }
li.erreur { border-color: #c62828; }
.aide { color: #c62828; }
code { background: #eee; padding: 1px 6px; border-radius: 4px; }
</style>
