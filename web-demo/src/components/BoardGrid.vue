<script setup lang="ts">
import { diagonals, gridHeight, gridWidth, horizontal, marks, riverY, vertical, viewBox } from '../boardGeometry'
</script>

<template>
  <svg class="grid" :viewBox="viewBox" aria-hidden="true">
    <g stroke="currentColor" fill="none" stroke-width="2.5">
      <g class="ranks">
        <line v-for="(segment, i) in horizontal" :key="i" v-bind="segment" />
      </g>
      <g class="files">
        <line v-for="(segment, i) in vertical" :key="i" v-bind="segment" />
      </g>
      <g class="palaces">
        <line v-for="(segment, i) in diagonals" :key="i" v-bind="segment" />
      </g>
      <rect x="-8" y="-8" :width="gridWidth + 16" :height="gridHeight + 16" stroke-width="4" />
      <g v-for="{ x, y, angles } in marks" :key="`${x}-${y}`" class="mark" :transform="`translate(${x} ${y})`">
        <path v-for="angle in angles" :key="angle" d="M8 24V8H24" :transform="`rotate(${angle})`" stroke-width="3" />
      </g>
    </g>
    <g class="river" text-anchor="middle" fill="currentColor" font-size="60" font-family="KaiTi, STKaiti, serif">
      <text :x="gridWidth / 4" :y="riverY" dy=".35em">楚　河</text>
      <text :x="gridWidth * 3 / 4" :y="riverY" dy=".35em">汉　界</text>
    </g>
  </svg>
</template>

<style scoped>
.grid {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  pointer-events: none;
  filter: drop-shadow(0 1px 0 #ffffff90);
}
</style>
