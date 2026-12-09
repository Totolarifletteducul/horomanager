<script setup lang="ts">
// Étape A4 : connexion puis page de test de la synchronisation.
// Hors-ligne, si une session existe déjà, on ouvre directement la base locale.
import { ref } from 'vue'
import { lireSession, seDeconnecter, type SessionLocale } from './api'
import Connexion from './components/Connexion.vue'
import PageSynchro from './components/PageSynchro.vue'
import { db, effacerTout } from './powersync/db'

const session = ref<SessionLocale | null>(lireSession())

async function deconnexion() {
  const enAttente = await db.getUploadQueueStats()
  if (enAttente.count > 0
      && !confirm('Des modifications ne sont pas encore envoyées au serveur. Elles seront perdues. Continuer ?')) {
    return
  }
  await effacerTout()
  await seDeconnecter().catch(() => undefined)
  session.value = null
}
</script>

<template>
  <Connexion v-if="!session" @connecte="(s) => (session = s)" />
  <PageSynchro v-else :key="session.atelier.id + session.utilisateur.id" :session="session" @deconnexion="deconnexion" />
</template>

<style>
body {
  margin: 0;
  font-family: system-ui, -apple-system, 'Segoe UI', sans-serif;
  font-size: 16px;
  background: #f6f5f2;
  color: #1d1d1b;
}
.page { max-width: 1100px; margin: 32px auto; padding: 0 24px; }
.page.etroite { max-width: 440px; margin-top: 64px; }
h1 { font-size: 26px; margin: 0 0 4px; }
h2 { font-size: 18px; margin: 0 0 12px; }
.sous-titre { margin: 0; color: #5f5e5a; }
.entete { display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 20px; }
.carte { background: #fff; border: 1px solid #ddd; border-radius: 10px; padding: 16px 18px; margin: 16px 0; }
form.carte { display: flex; flex-direction: column; gap: 14px; }
label { display: flex; flex-direction: column; gap: 4px; font-size: 14px; color: #5f5e5a; }
input, select { font: inherit; padding: 7px 9px; border: 1px solid #c9c8c3; border-radius: 6px; background: #fff; color: #1d1d1b; }
button { font: inherit; padding: 9px 14px; border-radius: 6px; border: 1px solid #1d1d1b; background: #1d1d1b; color: #fff; cursor: pointer; }
button:disabled { opacity: 0.5; cursor: wait; }
button.discret { background: transparent; color: #1d1d1b; }
button.orange { background: #b45309; border-color: #b45309; }
button.vert { background: #2e7d32; border-color: #2e7d32; }
button.large { display: block; width: 100%; margin: 8px 0; text-align: left; }
.indicateurs { display: flex; flex-wrap: wrap; gap: 10px; }
.indicateur { display: flex; align-items: center; gap: 8px; padding: 9px 14px; border-radius: 8px; background: #fff; border: 2px solid #ddd; }
.indicateur.ok { border-color: #2e7d32; }
.indicateur.attente { border-color: #b45309; }
.indicateur.hors { border-color: #c62828; }
.pastille { width: 10px; height: 10px; border-radius: 50%; background: #999; }
.ok .pastille { background: #2e7d32; }
.attente .pastille { background: #b45309; }
.hors .pastille { background: #c62828; }
.actions { display: flex; flex-wrap: wrap; align-items: flex-end; gap: 12px; margin: 20px 0 8px; }
.poste { width: 180px; }
table { width: 100%; border-collapse: collapse; font-size: 14px; }
th { text-align: left; color: #5f5e5a; font-weight: 500; padding: 6px; border-bottom: 1px solid #ddd; }
td { padding: 5px 6px; border-bottom: 1px solid #eee; }
td input { width: 100%; box-sizing: border-box; }
.numero { font-weight: 600; }
.provisoire { background: #fff3cd; color: #7a5b00; padding: 2px 8px; border-radius: 10px; font-size: 13px; }
.refus { border-color: #c62828; }
.refus ul { margin: 0; padding-left: 18px; }
.aide { color: #5f5e5a; font-size: 13px; }
.erreur, .texte-erreur { color: #c62828; }
.texte-ok { color: #2e7d32; }
</style>
