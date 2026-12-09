import { describe, expect, it } from 'vitest'
import { creerLecteur } from '../composables/douchette'

const JETON = '3f2b8c1e-9a4d-4e2f-8b7a-1c2d3e4f5a6b'
function taper(lecteur: ReturnType<typeof creerLecteur>, texte: string, ecart: number, cible: unknown = document.body) {
  let temps = 1000
  for (const c of [...texte, 'Enter']) {
    lecteur({ key: c === 'Enter' ? 'Enter' : c, ctrlKey: false, metaKey: false, altKey: false, timeStamp: temps, target: cible as EventTarget })
    temps += ecart
  }
}

describe('douchette', () => {
  it('reconnaît une URL de suivi scannée vite', () => {
    const vus: string[] = []
    taper(creerLecteur((j) => vus.push(j)), `http://localhost:5173/suivi/${JETON}`, 5)
    expect(vus).toEqual([JETON])
  })
  it('ignore une frappe humaine (lente)', () => {
    const vus: string[] = []
    taper(creerLecteur((j) => vus.push(j)), JETON, 150)
    expect(vus).toEqual([])
  })
  it('laisse le texte aux champs de saisie', () => {
    const vus: string[] = []
    taper(creerLecteur((j) => vus.push(j)), JETON, 5, document.createElement('input'))
    expect(vus).toEqual([])
  })
})
