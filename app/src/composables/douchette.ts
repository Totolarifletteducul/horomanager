// =====================================================================
// Douchette USB (lecteur de codes-barres / QR) : elle se comporte comme un
// clavier qui tape très vite puis Entrée. On reconnaît une saisie rapide
// hors d'un champ texte, on en extrait le jeton du bon de dépôt et on
// ouvre la réparation correspondante. Dans un champ (recherche), le texte
// scanné arrive normalement dans le champ.
// =====================================================================
import { onMounted, onUnmounted } from 'vue'
import { jetonDepuisScan } from '../reparations'

/** Écart maximal entre deux caractères d'une douchette (une personne tape plus lentement). */
export const ECART_MAX_MS = 50

export function creerLecteur(surJeton: (jeton: string) => void) {
  let tampon = ''
  let dernier = 0
  return (e: Pick<KeyboardEvent, 'key' | 'ctrlKey' | 'metaKey' | 'altKey' | 'timeStamp' | 'target'> & { preventDefault?: () => void }) => {
    const cible = e.target as HTMLElement | null
    if (cible && (cible.tagName === 'INPUT' || cible.tagName === 'TEXTAREA' || cible.tagName === 'SELECT' || cible.isContentEditable)) return
    if (e.ctrlKey || e.metaKey || e.altKey) return
    if (e.timeStamp - dernier > ECART_MAX_MS) tampon = ''
    dernier = e.timeStamp
    if (e.key === 'Enter') {
      const jeton = tampon.length >= 20 ? jetonDepuisScan(tampon) : null
      tampon = ''
      if (jeton) {
        e.preventDefault?.()
        surJeton(jeton)
      }
      return
    }
    if (e.key.length === 1) tampon += e.key
  }
}

export function useDouchette(surJeton: (jeton: string) => void) {
  const lecteur = creerLecteur(surJeton)
  onMounted(() => window.addEventListener('keydown', lecteur))
  onUnmounted(() => window.removeEventListener('keydown', lecteur))
}
