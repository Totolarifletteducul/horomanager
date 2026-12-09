<script setup lang="ts">
import { t } from '../i18n'
</script>

<template>
  <h1>{{ t('pages.introuvable.titre') }}</h1>
  <p>{{ t('pages.introuvable.texte') }}</p>
  <RouterLink to="/">{{ t('pages.introuvable.retour') }}</RouterLink>
</template>
