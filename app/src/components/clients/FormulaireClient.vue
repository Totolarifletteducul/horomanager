<script setup lang="ts">
// Création / modification d'un client, dans une fenêtre.
// Avertit si un client avec le même téléphone ou le même email existe déjà.
import { useQuery } from '@powersync/vue'
import { computed, reactive, ref, watch } from 'vue'
import { emailValide, nomComplet, trouverDoublons, type ClientResume } from '../../clients'
import { notifier } from '../../composables/notifications'
import { creer, modifier } from '../../donnees'
import { t } from '../../i18n'
import Bouton from '../ui/Bouton.vue'
import Champ from '../ui/Champ.vue'
import Modale from '../ui/Modale.vue'

export interface ClientFormulaire {
  civilite: string; prenom: string; nom: string; email: string; telephone: string
  adresse: string; code_postal: string; ville: string; pays: string; langue: string
  consentement_relances: number; notes: string
}

const ouverte = defineModel<boolean>('ouverte', { default: false })
const props = defineProps<{ client?: (Partial<ClientFormulaire> & { id: string }) | null; nomPropose?: string }>()
const emit = defineEmits<{ enregistre: [id: string]; ouvrirExistant: [id: string] }>()

const vide = (): ClientFormulaire => ({
  civilite: '', prenom: '', nom: '', email: '', telephone: '', adresse: '', code_postal: '',
  ville: '', pays: 'CH', langue: 'fr', consentement_relances: 0, notes: '',
})
const f = reactive<ClientFormulaire>(vide())
const tente = ref(false)

watch(ouverte, (v) => {
  if (!v) return
  tente.value = false
  Object.assign(f, vide())
  if (props.client) {
    for (const [cle, valeur] of Object.entries(props.client)) {
      if (cle in f) (f as unknown as Record<string, unknown>)[cle] = valeur ?? ''
    }
    f.consentement_relances = Number(props.client.consentement_relances ?? 0)
  } else if (props.nomPropose) {
    f.nom = props.nomPropose
  }
})

const { data: existants } = useQuery<ClientResume>(
  'SELECT id, prenom, nom, email, telephone, ville FROM clients WHERE anonymise_le IS NULL',
)
const doublons = computed(() => trouverDoublons(existants.value, f, props.client?.id))

const erreurNom = computed(() => (tente.value && !f.nom.trim() ? t('clients.erreurNom') : ''))
const erreurEmail = computed(() => (!emailValide(f.email) ? t('clients.erreurEmail') : ''))

async function enregistrer() {
  tente.value = true
  if (!f.nom.trim() || erreurEmail.value) return
  const valeurs = {
    civilite: f.civilite || null, prenom: f.prenom.trim() || null, nom: f.nom.trim(),
    email: f.email.trim() || null, telephone: f.telephone.trim() || null, adresse: f.adresse.trim() || null,
    code_postal: f.code_postal.trim() || null, ville: f.ville.trim() || null, pays: f.pays || null,
    langue: f.langue || 'fr', consentement_relances: f.consentement_relances ? 1 : 0, notes: f.notes.trim() || null,
  }
  let id: string
  if (props.client) {
    id = props.client.id
    await modifier('clients', id, props.client as Record<string, string | number | null>, valeurs)
    notifier('succes', t('clients.modifie'))
  } else {
    id = await creer('clients', valeurs)
    notifier('succes', t('clients.cree'), nomComplet(valeurs))
  }
  ouverte.value = false
  emit('enregistre', id)
}
</script>

<template>
  <Modale v-model:ouverte="ouverte" :titre="client ? t('clients.modifier') : t('clients.nouveau')" large>
    <form class="grille" @submit.prevent="enregistrer">
      <div class="ligne3">
        <label class="petit">{{ t('clients.civilite') }}
          <select v-model="f.civilite">
            <option value=""></option>
            <option value="Mme">{{ t('clients.mme') }}</option>
            <option value="M.">{{ t('clients.m') }}</option>
          </select>
        </label>
        <Champ v-model="f.prenom" :libelle="t('clients.prenom')" autocomplete="off" />
        <Champ v-model="f.nom" :libelle="t('clients.nom')" requis :erreur="erreurNom" autocomplete="off" />
      </div>
      <div class="ligne2">
        <Champ v-model="f.telephone" :libelle="t('clients.telephone')" type="tel" autocomplete="off" />
        <Champ v-model="f.email" :libelle="t('clients.email')" type="email" :erreur="erreurEmail" autocomplete="off" />
      </div>

      <div v-if="doublons.length" class="doublons" role="alert">
        <strong>{{ t('clients.doublonTitre') }}</strong>
        <div v-for="d in doublons" :key="d.client.id" class="doublon">
          <span>{{ nomComplet(d.client) }} — {{ d.raison === 'telephone' ? d.client.telephone : d.client.email }}
            ({{ t(`clients.doublon_${d.raison}`) }})</span>
          <Bouton variante="secondaire" @click="ouverte = false; emit('ouvrirExistant', d.client.id)">{{ t('clients.utiliserExistant') }}</Bouton>
        </div>
      </div>

      <Champ v-model="f.adresse" :libelle="t('clients.adresse')" autocomplete="off" />
      <div class="ligne3">
        <Champ v-model="f.code_postal" :libelle="t('clients.codePostal')" autocomplete="off" />
        <Champ v-model="f.ville" :libelle="t('clients.ville')" autocomplete="off" />
        <label class="petit">{{ t('clients.pays') }}
          <select v-model="f.pays">
            <option value="CH">Suisse</option><option value="FR">France</option><option value="IT">Italie</option>
            <option value="DE">Allemagne</option><option value="AT">Autriche</option><option value="BE">Belgique</option>
            <option value="LU">Luxembourg</option><option value="">—</option>
          </select>
        </label>
      </div>
      <div class="ligne2">
        <label class="petit">{{ t('clients.langue') }}
          <select v-model="f.langue">
            <option value="fr">Français</option><option value="de">Deutsch</option>
            <option value="it">Italiano</option><option value="en">English</option>
          </select>
        </label>
        <label class="case">
          <input v-model="f.consentement_relances" type="checkbox" :true-value="1" :false-value="0" />
          {{ t('clients.consentement') }}
        </label>
      </div>
      <label class="petit">{{ t('clients.notes') }}<textarea v-model="f.notes" rows="3"></textarea></label>
      <div class="pied">
        <Bouton variante="secondaire" @click="ouverte = false">{{ t('commun.annuler') }}</Bouton>
        <Bouton type="submit">{{ t('commun.enregistrer') }}</Bouton>
      </div>
    </form>
  </Modale>
</template>

<style scoped>
.grille { display: flex; flex-direction: column; gap: 0.9rem; }
.ligne2 { display: grid; grid-template-columns: 1fr 1fr; gap: 0.9rem; align-items: end; }
.ligne3 { display: grid; grid-template-columns: 8rem 1fr 1fr; gap: 0.9rem; align-items: start; }
.ligne3:has(.petit:last-child) { grid-template-columns: 8rem 1fr 10rem; }
@media (max-width: 640px) { .ligne2, .ligne3, .ligne3:has(.petit:last-child) { grid-template-columns: 1fr; } }
.petit { display: flex; flex-direction: column; gap: 0.3rem; font-weight: 550; }
select, textarea {
  min-height: var(--tactile); padding: 0.5rem 0.75rem; border: 1px solid var(--bord);
  border-radius: var(--rayon); background: var(--surface); font-weight: 400;
}
.case { display: flex; align-items: center; gap: 0.6rem; min-height: var(--tactile); }
.case input { width: 22px; height: 22px; }
.doublons {
  background: var(--accent-doux); border: 1px solid var(--alerte); border-radius: var(--rayon);
  padding: 0.75rem 0.9rem; display: flex; flex-direction: column; gap: 0.5rem;
}
.doublon { display: flex; justify-content: space-between; align-items: center; gap: 0.75rem; flex-wrap: wrap; }
.pied { display: flex; justify-content: flex-end; gap: 0.6rem; margin-top: 0.4rem; }
</style>
