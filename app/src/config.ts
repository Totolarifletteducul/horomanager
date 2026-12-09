// Adresse publique du portail de suivi (lien du QR code du bon de dépôt).
// Développement : http://localhost:5173/suivi/<jeton> ; production : VITE_URL_PORTAIL.
export function urlPortail(jeton: string): string {
  const base = import.meta.env.VITE_URL_PORTAIL ?? `${window.location.origin}/suivi`
  return `${base.replace(/\/$/, '')}/${jeton}`
}
