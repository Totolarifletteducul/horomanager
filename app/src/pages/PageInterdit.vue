<script setup lang="ts">
import { t } from '../i18n'
</script>

<template>
  <h1>{{ t('pages.interdit.titre') }}</h1>
  <p>{{ t('pages.interdit.texte') }}</p>
  <RouterLink to="/">{{ t('pages.introuvable.retour') }}</RouterLink>
</template>
