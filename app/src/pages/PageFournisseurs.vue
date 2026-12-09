<script setup lang="ts">
// Fournisseurs : liste et fiche (création, modification).
import { useQuery } from '@powersync/vue'
import { Plus } from '@lucide/vue'
import { computed, ref } from 'vue'
import Bouton from '../components/ui/Bouton.vue'
import Modale from '../components/ui/Modale.vue'
import TableauTriable from '../components/ui/TableauTriable.vue'
import { emailValide } from '../clients'
import { notifier } from '../composables/notifications'
import { creer, modifier } from '../donnees'
import { t } from '../i18n'
import { role } from '../session'

type Fournisseur = { id: string; nom: string; contact: string | null; email: string | null; telephone: string | null; site_web: string | null; adresse: string | null; delai_jours: number | null; notes: string | null; actif: number; nb_pieces: number }
const { data: liste } = useQuery<Fournisseur>(`SELECT f.*, (SELECT COUNT(*) FROM pieces p WHERE p.fournisseur_id = f.id) AS nb_pieces FROM fournisseurs f ORDER BY f.actif DESC, f.nom`)
const peutModifier = computed(() => role.value !== 'comptoir')

const ouverte = ref(false)
const edite = ref<Fournisseur | null>(null)
const f = ref({ nom: '', contact: '', email: '', telephone: '', site_web: '', adresse: '', delai: '', notes: '', actif: true })
function ouvrir(x: Fournisseur | null) {
  edite.value = x
  f.value = { nom: x?.nom ?? '', contact: x?.contact ?? '', email: x?.email ?? '', telephone: x?.telephone ?? '', site_web: x?.site_web ?? '',
    adresse: x?.adresse ?? '', delai: x?.delai_jours === null || x?.delai_jours === undefined ? '' : String(x.delai_jours), notes: x?.notes ?? '', actif: x ? !!x.actif : true }
  ouverte.value = true
}
async function enregistrer() {
  if (!f.value.nom.trim()) return notifier('erreur', t('fournisseurs.nomObligatoire'))
  if (f.value.email.trim() && !emailValide(f.value.email.trim())) return notifier('erreur', t('fournisseurs.emailInvalide'))
  const delai = f.value.delai.trim() ? Number(f.value.delai) : null
  if (delai !== null && !(delai >= 0)) return notifier('erreur', t('parametres.valeursInvalides'))
  const v = { nom: f.value.nom.trim(), contact: f.value.contact.trim() || null, email: f.value.email.trim() || null, telephone: f.value.telephone.trim() || null,
    site_web: f.value.site_web.trim() || null, adresse: f.value.adresse.trim() || null, delai_jours: delai, notes: f.value.notes.trim() || null, actif: f.value.actif ? 1 : 0 }
  const x = edite.value
  if (x) await modifier('fournisseurs', x.id, { nom: x.nom, contact: x.contact, email: x.email, telephone: x.telephone, site_web: x.site_web, adresse: x.adresse, delai_jours: x.delai_jours, notes: x.notes, actif: x.actif ? 1 : 0 }, v)
  else await creer('fournisseurs', v)
  notifier('succes', t('reparations.enregistre'))
  ouverte.value = false
}
</script>

<template>
  <div class="entete">
    <h1>{{ t('menu.fournisseurs') }}</h1>
    <Bouton v-if="peutModifier" @click="ouvrir(null)"><Plus :size="18" aria-hidden="true" />{{ t('fournisseurs.nouveau') }}</Bouton>
  </div>
  <TableauTriable :colonnes="[{ cle: 'nom', titre: t('fournisseurs.nom') }, { cle: 'contact', titre: t('fournisseurs.contact') }, { cle: 'email', titre: t('clients.email') }, { cle: 'telephone', titre: t('clients.telephone') }, { cle: 'delai_jours', titre: t('stock.delai'), alignement: 'droite' }, { cle: 'nb_pieces', titre: t('fournisseurs.pieces'), alignement: 'droite' }]"
    :lignes="liste" @choisir="(x) => peutModifier && ouvrir(x)">
    <template #cellule-nom="{ ligne }"><span :class="{ inactif: !ligne.actif }">{{ ligne.nom }}</span></template>
  </TableauTriable>

  <Modale v-model:ouverte="ouverte" :titre="edite ? edite.nom : t('fournisseurs.nouveau')">
    <div class="corps">
      <label class="champ">{{ t('fournisseurs.nom') }} *<input v-model="f.nom" /></label>
      <div class="deux">
        <label class="champ">{{ t('fournisseurs.contact') }}<input v-model="f.contact" /></label>
        <label class="champ">{{ t('clients.telephone') }}<input v-model="f.telephone" /></label>
      </div>
      <label class="champ">{{ t('clients.email') }}<input v-model="f.email" type="email" :placeholder="t('fournisseurs.emailAide')" /></label>
      <label class="champ">{{ t('fournisseurs.site') }}<input v-model="f.site_web" /></label>
      <label class="champ">{{ t('clients.adresse') }}<textarea v-model="f.adresse" rows="2"></textarea></label>
      <label class="champ">{{ t('stock.delai') }}<input v-model="f.delai" inputmode="numeric" /></label>
      <label class="champ">{{ t('facturation.notes') }}<textarea v-model="f.notes" rows="2"></textarea></label>
      <label class="case"><input v-model="f.actif" type="checkbox" />{{ t('fournisseurs.actif') }}</label>
    </div>
    <template #pied>
      <Bouton variante="secondaire" @click="ouverte = false">{{ t('commun.annuler') }}</Bouton>
      <Bouton @click="enregistrer">{{ t('commun.enregistrer') }}</Bouton>
    </template>
  </Modale>
</template>

<style scoped>
.entete { display: flex; justify-content: space-between; align-items: center; margin-bottom: 1rem; }
.entete h1 { margin: 0; }
.corps { display: flex; flex-direction: column; gap: 0.7rem; }
.deux { display: grid; grid-template-columns: 1fr 1fr; gap: 0.7rem; }
.champ { display: flex; flex-direction: column; gap: 0.3rem; font-weight: 550; }
input, textarea { min-height: var(--tactile); padding: 0.4rem 0.7rem; border: 1px solid var(--bord); border-radius: var(--rayon); background: var(--surface); font: inherit; font-weight: 400; }
.case { display: flex; gap: 0.5rem; align-items: center; }
.case input { width: 22px; height: 22px; min-height: 0; }
.inactif { opacity: 0.5; text-decoration: line-through; }
</style>
