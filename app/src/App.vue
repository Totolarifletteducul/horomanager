<script setup lang="ts">
// Les pages publiques (connexion) s'affichent seules ; les autres dans la coque.
import { useRoute } from 'vue-router'
import CoqueApp from './components/layout/CoqueApp.vue'
import Notifications from './components/ui/Notifications.vue'

const route = useRoute()
</script>

<template>
  <RouterView v-if="route.meta.public" />
  <CoqueApp v-else />
  <Notifications />
</template>
