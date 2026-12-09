// Petites notifications en bas de l'écran (succès, info, erreur).
import { ref } from 'vue'

export type TypeNotification = 'succes' | 'info' | 'erreur'
export interface Notification {
  id: number
  type: TypeNotification
  titre: string
  texte?: string
}

export const notifications = ref<Notification[]>([])
let suivant = 1

export function notifier(type: TypeNotification, titre: string, texte?: string, dureeMs = 6000): number {
  const id = suivant++
  notifications.value = [...notifications.value, { id, type, titre, texte }].slice(-5)
  if (dureeMs > 0) setTimeout(() => fermerNotification(id), dureeMs)
  return id
}

export function fermerNotification(id: number): void {
  notifications.value = notifications.value.filter((n) => n.id !== id)
}
