// 棋盘共用一张棋子图。先显示文字，首选图加载失败时换另一档，两档都失败仍能下棋。
// 只切换外观，不修改棋子身份、棋局和计时。资源对应关系见 MEDIA.md。
import { onMounted, onUnmounted, ref } from 'vue'

export function usePieceAtlas() {
  const atlas = ref('')
  const low = window.matchMedia('(max-resolution: 1.5dppx)')
  let request = 0

  async function load() {
    const id = ++request
    const urls = ['/pieces.png', '/pieces-small.png']
    if (low.matches) urls.reverse()
    for (const url of urls) {
      const image = new Image()
      image.src = url
      try {
        await image.decode()
        if (id === request) atlas.value = url
        return
      } catch {
        if (id !== request) return
      }
    }
  }

  onMounted(() => {
    void load()
    low.addEventListener('change', load)
  })
  onUnmounted(() => {
    request++
    low.removeEventListener('change', load)
  })
  return atlas
}
