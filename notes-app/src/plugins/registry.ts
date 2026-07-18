import type { NotePlugin } from './types'

const plugins: NotePlugin[] = []

export function registerPlugin(plugin: NotePlugin) {
  if (plugins.some((p) => p.id === plugin.id)) return
  plugins.push(plugin)
}

export function getPlugin(id: string): NotePlugin | undefined {
  return plugins.find((p) => p.id === id)
}

export function allPlugins(): NotePlugin[] {
  return [...plugins]
}

/** Tìm plugin xử lý fenced code block theo language tag */
export function fencePlugin(lang: string): NotePlugin | undefined {
  return plugins.find((p) => p.fences?.includes(lang))
}
