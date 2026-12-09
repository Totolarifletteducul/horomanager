import { createPowerSyncPlugin } from '@powersync/vue'
import { createApp } from 'vue'
import App from './App.vue'
import { notifier } from './composables/notifications'
import { appliquerTheme } from './composables/theme'
import { t } from './i18n'
import { db, surRefus } from './powersync/db'
import { router } from './router'
import { demarrerSynchro } from './session'
import './styles/base.css'

appliquerTheme()

// Une modification refusée par le serveur est signalée à l'utilisateur
surRefus((r) => notifier('erreur', t('synchro.refusTitre'), t('synchro.refusTexte', { table: r.table, message: r.message }), 10000))

createApp(App)
  .use(router)
  .use(createPowerSyncPlugin({ database: db }))
  .mount('#app')

// Session déjà ouverte (même hors-ligne) : on lance la synchronisation
demarrerSynchro()
