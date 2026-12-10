// =====================================================================
// Pages de l'application et droits d'accès par rôle.
// Le menu de gauche est construit à partir de cette liste (meta.menu).
// =====================================================================
import {
  Activity, Boxes, FileText, LayoutDashboard, Settings, Truck, Users, Watch, Wrench,
} from '@lucide/vue'
import type { Component } from 'vue'
import { createRouter, createWebHistory, type RouteRecordRaw } from 'vue-router'
import { destination, type Role } from './roles'
import { role, session } from './session'

declare module 'vue-router' {
  interface RouteMeta {
    titre?: string            // clé de fr.json
    icone?: Component
    menu?: boolean            // affichée dans le menu de gauche
    roles?: readonly Role[]   // absent = tous les rôles
    public?: boolean          // accessible sans être connecté
    seule?: boolean           // affichée sans la coque (impression)
  }
}

export const routes: RouteRecordRaw[] = [
  { path: '/connexion', name: 'connexion', component: () => import('./pages/PageConnexion.vue'), meta: { public: true } },
  { path: '/suivi/:jeton', name: 'suivi', component: () => import('./pages/PagePortail.vue'), props: true, meta: { public: true } },
  { path: '/', name: 'tableau-de-bord', component: () => import('./pages/PageTableauDeBord.vue'),
    meta: { titre: 'menu.tableauDeBord', icone: LayoutDashboard, menu: true } },
  { path: '/reparations', name: 'reparations', component: () => import('./pages/PageReparations.vue'),
    meta: { titre: 'menu.reparations', icone: Wrench, menu: true } },
  { path: '/reparations/nouvelle', name: 'reception', component: () => import('./pages/PageReception.vue') },
  { path: '/reparations/:id', name: 'reparation', component: () => import('./pages/PageReparation.vue'), props: true },
  { path: '/reparations/:id/bon', name: 'impression', component: () => import('./pages/PageImpression.vue'), props: true,
    meta: { seule: true } },
  { path: '/clients', name: 'clients', component: () => import('./pages/PageClients.vue'),
    meta: { titre: 'menu.clients', icone: Users, menu: true } },
  { path: '/clients/:id', name: 'client', component: () => import('./pages/PageClient.vue'), props: true },
  { path: '/montres', name: 'montres', component: () => import('./pages/PageMontres.vue'),
    meta: { titre: 'menu.montres', icone: Watch, menu: true } },
  { path: '/montres/:id', name: 'montre', component: () => import('./pages/PageMontre.vue'), props: true },
  { path: '/devis-factures', name: 'devis-factures', component: () => import('./pages/PageDevisFactures.vue'),
    meta: { titre: 'menu.devisFactures', icone: FileText, menu: true } },
  { path: '/stock', name: 'stock', component: () => import('./pages/PageStock.vue'),
    meta: { titre: 'menu.stock', icone: Boxes, menu: true } },
  { path: '/stock/:id', name: 'piece', component: () => import('./pages/PagePiece.vue'), props: true },
  { path: '/commandes/:id', name: 'commande', component: () => import('./pages/PageCommande.vue'), props: true },
  { path: '/fournisseurs', name: 'fournisseurs', component: () => import('./pages/PageFournisseurs.vue'),
    meta: { titre: 'menu.fournisseurs', icone: Truck, menu: true } },
  { path: '/parametres', name: 'parametres', component: () => import('./pages/PageParametres.vue'),
    meta: { titre: 'menu.parametres', icone: Settings, menu: true, roles: ['proprietaire', 'horloger'] } },
  { path: '/outils/synchro', name: 'outil-synchro', component: () => import('./pages/PageOutilSynchro.vue'),
    meta: { titre: 'menu.outilSynchro', icone: Activity, menu: true, roles: ['proprietaire'] } },
  { path: '/interdit', name: 'interdit', component: () => import('./pages/PageInterdit.vue') },
  { path: '/:chemin(.*)*', name: 'introuvable', component: () => import('./pages/PageIntrouvable.vue') },
]

export const router = createRouter({
  history: createWebHistory(),
  routes,
})

router.beforeEach((vers) => {
  if (vers.name === 'connexion' && session.value) return { name: 'tableau-de-bord' }
  const decision = destination(vers.meta, session.value !== null, role.value)
  if (decision === 'connexion') return { name: 'connexion', query: { suite: vers.fullPath } }
  if (decision === 'interdit') return { name: 'interdit' }
  return true
})
