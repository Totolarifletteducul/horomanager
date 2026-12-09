<script setup lang="ts">
// Coque : menu + barre du haut + page courante. Ctrl+K ouvre la recherche.
import { onMounted, onUnmounted, ref } from 'vue'
import { notifier } from '../../composables/notifications'
import { useDouchette } from '../../composables/douchette'
import { t } from '../../i18n'
import { db } from '../../powersync/db'
import { sessionExpiree } from '../../powersync/db'
import { fermerSession } from '../../session'
import { useRouter } from 'vue-router'
import Bouton from '../ui/Bouton.vue'
import BarreHaut from './BarreHaut.vue'
import BarreLaterale from './BarreLaterale.vue'
import RechercheGlobale from './RechercheGlobale.vue'

const menuOuvert = ref(false)
const rechercheOuverte = ref(false)
const router = useRouter()

function raccourci(e: KeyboardEvent) {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
    e.preventDefault()
    rechercheOuverte.value = true
  }
}
onMounted(() => window.addEventListener('keydown', raccourci))
onUnmounted(() => window.removeEventListener('keydown', raccourci))

// Bon de dépôt scanné à la douchette : ouvre directement la réparation
useDouchette(async (jeton) => {
  const r = await db.getOptional<{ id: string }>('SELECT id FROM reparations WHERE public_token = ?', [jeton])
  if (r) router.push(`/reparations/${r.id}`)
  else notifier('erreur', t('reparations.scanInconnu'))
})

async function reconnecter() {
  if (await fermerSession()) router.push({ name: 'connexion' })
}
</script>

<template>
  <div class="coque">
    <BarreLaterale :ouvert="menuOuvert" @fermer="menuOuvert = false" />
    <div class="principal">
      <BarreHaut @menu="menuOuvert = true" @rechercher="rechercheOuverte = true" />
      <div v-if="sessionExpiree" class="bandeau" role="alert">
        <span>{{ t('connexion.sessionExpiree') }}</span>
        <Bouton variante="secondaire" @click="reconnecter">{{ t('connexion.reconnecter') }}</Bouton>
      </div>
      <main class="contenu">
        <RouterView />
      </main>
    </div>
    <RechercheGlobale v-model:ouverte="rechercheOuverte" />
  </div>
</template>

<style scoped>
.coque { display: flex; min-height: 100vh; }
.principal { flex: 1; min-width: 0; display: flex; flex-direction: column; }
.contenu { padding: 1.5rem; max-width: 1280px; width: 100%; }
.bandeau {
  display: flex; align-items: center; justify-content: space-between; gap: 1rem; flex-wrap: wrap;
  padding: 0.6rem 1.25rem; background: var(--accent-doux); border-bottom: 1px solid var(--bord);
}
@media (max-width: 900px) { .contenu { padding: 1rem; } }
</style>
