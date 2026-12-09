// Réparations actives avec leurs alertes, selon le délai réglé pour l'atelier.
import { useQuery } from '@powersync/vue'
import { computed, onUnmounted, ref } from 'vue'
import { alertes, type Alerte } from '../reparations'
import { SQL_REPARATIONS, type LigneReparation } from '../requetes'

export function useAlertesAtelier() {
  const { data: lignes } = useQuery<LigneReparation & { controle_qualite: string | null }>(
    `SELECT x.*, r2.controle_qualite FROM (${SQL_REPARATIONS}) x JOIN reparations r2 ON r2.id = x.id
      WHERE x.statut NOT IN ('rendue', 'annulee') ORDER BY x.date_promise IS NULL, x.date_promise`)
  const { data: reglages } = useQuery<{ delai: number | null }>('SELECT delai_alerte_jours AS delai FROM ateliers LIMIT 1')
  const maintenant = ref(new Date())
  const minuterie = setInterval(() => (maintenant.value = new Date()), 60_000)
  onUnmounted(() => clearInterval(minuterie))

  const delai = computed(() => reglages.value[0]?.delai ?? 7)
  const actives = computed(() => lignes.value.map((l) => ({ ...l, alertes: alertes(l, maintenant.value, delai.value) })))
  const compte = computed(() => {
    const c: Record<Alerte, number> = { en_retard: 0, bloquee: 0, devis_sans_reponse: 0, non_retiree: 0 }
    for (const l of actives.value) for (const a of l.alertes) c[a]++
    return c
  })
  return { actives, compte, delai }
}
