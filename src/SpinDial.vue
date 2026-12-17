<script setup lang="ts">
import type { Point } from './model'
defineProps<{ requested: Point; actual: Point; adjusted: boolean }>()
</script>

<template>
  <button class="dial">
    <span class="cueball"></span>
    <i
      v-if="adjusted"
      class="requested"
      :style="{ left: 50 + requested.x * 36 + '%', top: 50 - requested.z * 36 + '%' }"
    ></i>
    <i :style="{ left: 50 + actual.x * 36 + '%', top: 50 - actual.z * 36 + '%' }"></i>
  </button>
</template>
