<script setup lang="ts">
// Recherche globale (Ctrl+K) dans la base LOCALE : marche aussi hors-ligne.
import { usePowerSync } from '@powersync/vue'
import { ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import BadgeStatut from '../ui/BadgeStatut.vue'
import Modale from '../ui/Modale.vue'
import { normaliserSerie } from '../../clients'
import { t } from '../../i18n'
import { jetonDepuisScan } from '../../reparations'

const ouverte = defineModel<boolean>('ouverte', { default: false })
const db = usePowerSync()
const router = useRouter()

interface Resultat { type: 'reparations' | 'clients' | 'montres' | 'pieces'; id: string; titre: string; detail: string; statut?: string }
const saisie = ref('')
const resultats = ref<Resultat[]>([])
let compteur = 0

watch(ouverte, (v) => { if (v) { saisie.value = ''; resultats.value = [] } })

watch(saisie, async (texte) => {
  const q = texte.trim()
  const ce = ++compteur
  if (q.length < 2 || !db?.value) { resultats.value = []; return }
  const motif = `%${q}%`
  const [reps, clis, mons, pcs] = await Promise.all([
    db.value.getAll<{ id: string; numero: string | null; statut: string; demande_client: string | null; marque: string | null; modele: string | null }>(
      `SELECT r.id, r.numero, r.statut, r.demande_client, m.marque, m.modele
         FROM reparations r LEFT JOIN montres m ON m.id = r.montre_id
        WHERE r.numero LIKE ?1 OR r.demande_client LIKE ?1 OR m.marque LIKE ?1 OR m.modele LIKE ?1 OR r.public_token = ?2
        ORDER BY r.created_at DESC LIMIT 8`, [motif, jetonDepuisScan(q) ?? '']),
    db.value.getAll<{ id: string; prenom: string | null; nom: string | null; telephone: string | null; email: string | null }>(
      `SELECT id, prenom, nom, telephone, email FROM clients
        WHERE anonymise_le IS NULL AND (nom LIKE ?1 OR prenom LIKE ?1 OR telephone LIKE ?1 OR email LIKE ?1
              OR (prenom || ' ' || nom) LIKE ?1)
        ORDER BY nom LIMIT 8`, [motif]),
    db.value.getAll<{ id: string; marque: string | null; modele: string | null; reference: string | null; numero_serie: string | null }>(
      `SELECT id, marque, modele, reference, numero_serie FROM montres
        WHERE marque LIKE ?1 OR modele LIKE ?1 OR reference LIKE ?1 OR numero_serie LIKE ?1
           OR replace(replace(replace(upper(numero_serie), ' ', ''), '-', ''), '.', '') LIKE ?2
        ORDER BY marque LIMIT 8`, [motif, `%${normaliserSerie(q)}%`]),
    db.value.getAll<{ id: string; designation: string; reference: string | null; emplacement: string | null }>(
      `SELECT id, designation, reference, emplacement FROM pieces
        WHERE reference LIKE ?1 OR designation LIKE ?1 OR calibres_compatibles LIKE ?1 ORDER BY designation LIMIT 6`, [motif]),
  ])
  if (ce !== compteur) return   // une frappe plus récente a déjà relancé la recherche
  resultats.value = [
    ...reps.map((r) => ({ type: 'reparations' as const, id: r.id, titre: r.numero ?? t('commun.provisoire'),
      detail: [r.marque, r.modele, r.demande_client].filter(Boolean).join(' — '), statut: r.statut })),
    ...clis.map((c) => ({ type: 'clients' as const, id: c.id, titre: [c.prenom, c.nom].filter(Boolean).join(' '),
      detail: [c.telephone, c.email].filter(Boolean).join(' — ') })),
    ...mons.map((m) => ({ type: 'montres' as const, id: m.id, titre: [m.marque, m.modele].filter(Boolean).join(' '),
      detail: [m.reference, m.numero_serie].filter(Boolean).join(' — ') })),
    ...pcs.map((p) => ({ type: 'pieces' as const, id: p.id, titre: p.designation, detail: [p.reference, p.emplacement].filter(Boolean).join(' — ') })),
  ]
})

function ouvrir(r: Resultat) {
  ouverte.value = false
  if (r.type === 'clients') router.push(`/clients/${r.id}`)
  else if (r.type === 'montres') router.push(`/montres/${r.id}`)
  else if (r.type === 'pieces') router.push(`/stock/${r.id}`)
  else router.push(`/reparations/${r.id}`)
}

const groupes = ['reparations', 'clients', 'montres', 'pieces'] as const
</script>

<template>
  <Modale v-model:ouverte="ouverte" :titre="t('commun.rechercher')" large>
    <input v-model="saisie" class="saisie" type="search" :placeholder="t('recherche.placeholder')" :aria-label="t('commun.rechercher')" />
    <p v-if="saisie.trim().length < 2" class="aide">{{ t('recherche.minimum') }}</p>
    <p v-else-if="resultats.length === 0" class="aide">{{ t('commun.aucunResultat') }}</p>
    <template v-for="g in groupes" :key="g">
      <section v-if="resultats.some((r) => r.type === g)">
        <h3>{{ t(`recherche.${g}`) }}</h3>
        <button v-for="r in resultats.filter((x) => x.type === g)" :key="r.id" class="resultat" @click="ouvrir(r)">
          <span class="titre">{{ r.titre }} <BadgeStatut v-if="r.statut" :statut="r.statut" /></span>
          <span class="detail">{{ r.detail }}</span>
        </button>
      </section>
    </template>
  </Modale>
</template>

<style scoped>
.saisie {
  width: 100%; min-height: 52px; padding: 0.6rem 0.9rem; font-size: 1.1rem;
  border: 2px solid var(--bord); border-radius: var(--rayon); background: var(--surface);
}
h3 { font-size: 0.95rem; color: var(--texte-doux); margin: 1rem 0 0.3rem; text-transform: uppercase; letter-spacing: 0.04em; }
.resultat {
  display: flex; flex-direction: column; align-items: flex-start; width: 100%; text-align: left;
  min-height: var(--tactile); padding: 0.55rem 0.75rem; border: 0; border-radius: var(--rayon);
  background: transparent; cursor: pointer;
}
.resultat:hover, .resultat:focus-visible { background: var(--accent-doux); }
.titre { display: flex; gap: 0.5rem; align-items: center; font-weight: 600; }
.detail { color: var(--texte-doux); font-size: 0.95rem; }
.aide { margin-top: 0.75rem; }
</style>
