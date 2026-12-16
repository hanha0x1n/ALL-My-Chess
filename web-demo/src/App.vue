<script setup lang="ts">
import { computed, ref } from 'vue'

// 本练习固定红方先行，每次点击恰好走一步。
const count = ref(0)
const redMoves = computed(() => Math.ceil(count.value / 2))
const blackMoves = computed(() => count.value - redMoves.value)
const currentPlayer = computed(() => count.value % 2 === 0 ? '红方' : '黑方')

function move() {
  count.value++
}

function resetGame() {
  count.value = 0
}
</script>

<template>
  <main class="game">
    <h1>中国象棋</h1>
    <p>项目开发版本 v0.4</p>

    <section aria-live="polite" aria-atomic="true">
      <span class="piece" :class="{ red: currentPlayer === '红方' }" aria-hidden="true">
        {{ currentPlayer === '红方' ? '帅' : '将' }}
      </span>
      <h2>当前行棋方：{{ currentPlayer }}</h2>
      <p>已行棋 {{ count }} 步</p>
      <div class="scores">
        <span class="red">红方行棋：{{ redMoves }} 步</span>
        <span>黑方行棋：{{ blackMoves }} 步</span>
      </div>
    </section>

    <div class="actions">
      <button class="primary" @click="move">模拟行棋</button>
      <button :disabled="count === 0" @click="resetGame">重新开始</button>
    </div>
  </main>
</template>

<style scoped>
.game {
  --red: #b3261e;
  width: min(90%, 460px);
  margin: 10vh auto;
}

h1 {
  margin: 0 0 12px;
  font: bold 48px/1.3 'STKaiti', 'KaiTi', serif;
  letter-spacing: 0.08em;
}

.piece {
  display: inline-grid;
  place-items: center;
  width: 60px;
  height: 60px;
  margin-bottom: 12px;
  border: 4px double currentColor;
  border-radius: 50%;
  color: var(--text-h);
  font: bold 36px/1 'KaiTi', serif;
}

h1, .red {
  color: var(--red);
}

section {
  margin: 32px 0;
  padding: 28px 0;
  border-block: 1px solid var(--border);
  font-variant-numeric: tabular-nums;
}

.scores, .actions {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 12px 24px;
}

.scores {
  margin-top: 18px;
  color: var(--text-h);
}

button {
  padding: 12px 22px;
  font: inherit;
  color: var(--text-h);
  background: transparent;
  border: 1px solid currentColor;
  border-radius: 8px;
  cursor: pointer;
}

.primary {
  color: white;
  background: #b3261e;
  border-color: #b3261e;
}

button:disabled {
  opacity: 0.45;
  cursor: default;
}

@media (prefers-color-scheme: dark) {
  .game {
    --red: #ff938a;
  }
}
</style>
