<script setup lang="ts">
// Galerie d'une réparation : prise de photo (caméra du téléphone / tablette)
// ou glisser-déposer (PC), classement par type, agrandissement, comparaison
// avant / après côte à côte. Fonctionne hors-ligne (envoi au retour du réseau).
import { useQuery } from '@powersync/vue'
import { Camera, CloudOff, Columns2, RefreshCw, Trash2 } from '@lucide/vue'
import { computed, ref } from 'vue'
import { notifier } from '../../composables/notifications'
import { formaterDate } from '../../format'
import { t } from '../../i18n'
import { peutSupprimer, TYPES_PHOTO, typeParDefaut, type TypePhoto } from '../../photos'
import { ajouterPhoto, erreurEnvoi, reessayerEnvois, supprimerPhoto } from '../../photos/file'
import { role } from '../../session'
import Bouton from '../ui/Bouton.vue'
import Modale from '../ui/Modale.vue'
import VignettePhoto from './VignettePhoto.vue'

const props = defineProps<{ reparationId: string; statut: string }>()
const params = computed(() => [props.reparationId])

type Photo = { id: string; cle_s3: string; type: string; legende: string | null; created_at: string; etat: number | null; qui: string | null }
const { data: photos } = useQuery<Photo>(
  `SELECT p.id, p.cle_s3, p.type, p.legende, p.created_at, a.state AS etat, m.nom_affiche AS qui
     FROM photos p LEFT JOIN attachments a ON a.id = p.id LEFT JOIN membres m ON m.id = p.membre_id
    WHERE p.reparation_id = ? ORDER BY p.created_at`, params)
const parType = computed(() => TYPES_PHOTO.map((ty) => ({ type: ty, photos: photos.value.filter((p) => p.type === ty) })).filter((g) => g.photos.length))
const enAttente = computed(() => photos.value.filter((p) => p.etat === 0).length)

const type = ref<TypePhoto>(typeParDefaut(props.statut))
const legende = ref('')
const enCours = ref(0)
const fichiers = ref<HTMLInputElement | null>(null)
const survol = ref(false)

async function ajouter(liste: FileList | File[] | null | undefined) {
  const images = [...(liste ?? [])].filter((f) => f.type.startsWith('image/'))
  if (!images.length) return
  enCours.value = images.length
  let ok = 0
  for (const f of images) {
    try {
      await ajouterPhoto(props.reparationId, type.value, legende.value, f)
      ok++
    } catch {
      notifier('erreur', t('photos.illisible', { nom: f.name }))
    } finally {
      enCours.value--
    }
  }
  if (fichiers.value) fichiers.value.value = ''
  legende.value = ''
  if (ok) notifier('succes', t('photos.ajoutees', { n: ok }))
}
function deposer(e: DragEvent) {
  survol.value = false
  void ajouter(e.dataTransfer?.files)
}

const relance = ref(false)
async function reessayer() {
  relance.value = true
  try { await reessayerEnvois() } catch { /* l'erreur s'affiche sous la ligne */ } finally { relance.value = false }
}

const agrandie = ref<Photo | null>(null)
async function supprimer(p: Photo) {
  if (!peutSupprimer(role.value, p.type)) return notifier('erreur', t('photos.receptionProtegee'))
  await supprimerPhoto(p.id)
  agrandie.value = null
  notifier('succes', t('photos.supprimee'))
}

// Comparaison avant / après
const comparer = ref(false)
const avantId = ref<string | null>(null)
const apresId = ref<string | null>(null)
const avantCandidats = computed(() => photos.value.filter((p) => p.type === 'reception' || p.type === 'diagnostic'))
const apresCandidats = computed(() => photos.value.filter((p) => p.type === 'apres'))
function ouvrirComparaison() {
  avantId.value = avantCandidats.value[0]?.id ?? null
  apresId.value = apresCandidats.value.at(-1)?.id ?? null
  comparer.value = true
}
const photoPar = (id: string | null) => photos.value.find((p) => p.id === id) ?? null
</script>

<template>
  <div class="photos">
    <div class="ajout" :class="{ survol }" @dragover.prevent="survol = true" @dragleave="survol = false" @drop.prevent="deposer">
      <label class="champ">{{ t('photos.type') }}
        <select v-model="type"><option v-for="ty in TYPES_PHOTO" :key="ty" :value="ty">{{ t(`photos.types.${ty}`) }}</option></select>
      </label>
      <label class="champ large">{{ t('photos.legende') }}<input v-model="legende" :placeholder="t('photos.legendeAide')" /></label>
      <input ref="fichiers" type="file" accept="image/*" capture="environment" multiple class="cache" @change="ajouter(($event.target as HTMLInputElement).files)" />
      <Bouton :desactive="enCours > 0" @click="fichiers?.click()"><Camera :size="18" aria-hidden="true" />{{ enCours ? t('photos.compression', { n: enCours }) : t('photos.prendre') }}</Bouton>
      <p class="aide">{{ t('photos.deposerAide') }}</p>
    </div>

    <div class="infos">
      <span v-if="enAttente" class="attente"><CloudOff :size="16" aria-hidden="true" />{{ t('photos.enAttente', { n: enAttente }) }}</span>
      <Bouton v-if="enAttente" variante="discret" :desactive="relance" @click="reessayer"><RefreshCw :size="16" aria-hidden="true" />{{ t('photos.reessayer') }}</Bouton>
      <Bouton v-if="avantCandidats.length && apresCandidats.length" variante="secondaire" @click="ouvrirComparaison"><Columns2 :size="16" aria-hidden="true" />{{ t('photos.comparer') }}</Bouton>
    </div>

    <p v-if="enAttente && erreurEnvoi" class="erreur-envoi">{{ t('photos.erreurEnvoi', { detail: erreurEnvoi }) }}</p>
    <p v-if="!photos.length" class="aide">{{ t('photos.aucune') }}</p>
    <section v-for="g in parType" :key="g.type">
      <h3>{{ t(`photos.types.${g.type}`) }} <small>({{ g.photos.length }})</small></h3>
      <div class="grille">
        <button v-for="p in g.photos" :key="p.id" type="button" class="vignette" @click="agrandie = p">
          <VignettePhoto :id="p.id" :cle="p.cle_s3" :legende="p.legende" />
          <span v-if="p.etat === 0" class="badge" :title="t('photos.pasEncoreEnvoyee')"><CloudOff :size="14" /></span>
          <small v-if="p.legende">{{ p.legende }}</small>
        </button>
      </div>
    </section>

    <Modale :ouverte="!!agrandie" :titre="agrandie ? `${t(`photos.types.${agrandie.type}`)} — ${formaterDate(agrandie.created_at)}` : ''" large @update:ouverte="(v) => { if (!v) agrandie = null }">
      <template v-if="agrandie">
        <VignettePhoto :id="agrandie.id" :cle="agrandie.cle_s3" :legende="agrandie.legende" grande />
        <p v-if="agrandie.legende || agrandie.qui">{{ agrandie.legende }} <small v-if="agrandie.qui">— {{ agrandie.qui }}</small></p>
      </template>
      <template #pied>
        <Bouton v-if="agrandie && peutSupprimer(role, agrandie.type)" variante="danger" @click="supprimer(agrandie)"><Trash2 :size="16" aria-hidden="true" />{{ t('photos.supprimer') }}</Bouton>
        <Bouton variante="secondaire" @click="agrandie = null">{{ t('commun.fermer') }}</Bouton>
      </template>
    </Modale>

    <Modale v-model:ouverte="comparer" :titre="t('photos.comparer')" large>
      <div class="comparaison">
        <div>
          <select v-model="avantId"><option v-for="p in avantCandidats" :key="p.id" :value="p.id">{{ t(`photos.types.${p.type}`) }} — {{ formaterDate(p.created_at) }} {{ p.legende ?? '' }}</option></select>
          <VignettePhoto v-if="photoPar(avantId)" :id="photoPar(avantId)!.id" :cle="photoPar(avantId)!.cle_s3" grande />
        </div>
        <div>
          <select v-model="apresId"><option v-for="p in apresCandidats" :key="p.id" :value="p.id">{{ formaterDate(p.created_at) }} {{ p.legende ?? '' }}</option></select>
          <VignettePhoto v-if="photoPar(apresId)" :id="photoPar(apresId)!.id" :cle="photoPar(apresId)!.cle_s3" grande />
        </div>
      </div>
    </Modale>
  </div>
</template>

<style scoped>
.photos { display: flex; flex-direction: column; gap: 1rem; }
.ajout { display: flex; flex-wrap: wrap; gap: 0.7rem; align-items: flex-end; padding: 0.9rem; border: 2px dashed var(--bord); border-radius: var(--rayon); }
.ajout.survol { border-color: var(--accent); background: var(--accent-doux); }
.ajout .aide { flex-basis: 100%; margin: 0; }
.champ { display: flex; flex-direction: column; gap: 0.3rem; font-weight: 550; }
.champ.large { flex: 1; min-width: 14rem; }
select, input { min-height: var(--tactile); padding: 0.4rem 0.7rem; border: 1px solid var(--bord); border-radius: var(--rayon); background: var(--surface); font: inherit; font-weight: 400; }
.cache { display: none; }
.infos { display: flex; gap: 1rem; align-items: center; flex-wrap: wrap; }
.erreur-envoi { margin: 0; padding: 0.5rem 0.8rem; border-left: 4px solid var(--erreur, #c0392b); font-size: 0.9rem; word-break: break-word; }
.attente { display: inline-flex; gap: 0.4rem; align-items: center; color: var(--attention, #a86400); }
h3 { margin: 0 0 0.5rem; font-size: 1rem; }
.grille { display: grid; grid-template-columns: repeat(auto-fill, minmax(160px, 1fr)); gap: 0.7rem; }
.vignette { position: relative; display: flex; flex-direction: column; gap: 0.25rem; padding: 0; border: 0; background: none; color: var(--texte); cursor: pointer; text-align: left; }
.vignette:focus-visible { outline: 3px solid var(--accent); border-radius: var(--rayon); }
.badge { position: absolute; top: 6px; right: 6px; display: flex; padding: 4px; border-radius: 999px; background: rgba(0,0,0,0.6); color: #fff; }
.comparaison { display: grid; grid-template-columns: 1fr 1fr; gap: 1rem; }
.comparaison > div { display: flex; flex-direction: column; gap: 0.5rem; }
@media (max-width: 700px) { .comparaison { grid-template-columns: 1fr; } }
</style>
