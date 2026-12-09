// =====================================================================
// Droits par rôle dans l'interface. La sécurité réelle est côté serveur
// (RLS + api/src/Droits.php) : ici on cache ce qui ne sert pas au rôle.
// =====================================================================
export type Role = 'proprietaire' | 'horloger' | 'comptoir'

export const TOUS: readonly Role[] = ['proprietaire', 'horloger', 'comptoir']

/** Le rôle peut-il voir une page réservée à `autorises` ? (pas de liste = tout le monde) */
export function peutVoir(role: Role | undefined, autorises?: readonly Role[]): boolean {
  if (!autorises) return true
  return role !== undefined && autorises.includes(role)
}

/** Marges et prix d'achat : jamais pour le comptoir. */
export function voitMarges(role: Role | undefined): boolean {
  return role === 'proprietaire' || role === 'horloger'
}

/** Décision d'accès, testable sans navigateur (voir tests/roles.test.ts). */
export function destination(
  meta: { public?: boolean; roles?: readonly Role[] },
  connecte: boolean,
  roleActuel: Role | undefined,
): 'ok' | 'connexion' | 'interdit' {
  if (meta.public) return 'ok'
  if (!connecte) return 'connexion'
  return peutVoir(roleActuel, meta.roles) ? 'ok' : 'interdit'
}
