import type { AudioItem, Category, Filter, Item, Source } from './inboxTypes'

const rank: Record<Category, number> = { question:-1, blocked: 0, approval: 1, playtest: 2, paused: 3, audio: 4, art: 5 }

function latest<T extends Source | AudioItem>(rows: T[]) {
  const snapshots = new Map<string, T>()
  for (const row of rows) {
    const key = JSON.stringify([row.project, row.id])
    const prior = snapshots.get(key)
    if (!prior || row.updated >= prior.updated) snapshots.set(key, row)
  }
  return snapshots.values()
}

function classify(task: Source): Category | undefined {
  if(task.status==='question'&&!task.trashed)return 'question'
  if (task.trashed || !['draft', 'decision', 'implemented', 'paused', 'blocked'].includes(task.status)) return
  if (task.dependency) return 'blocked'
  if (task.needsPlaytest || task.status === 'implemented') return 'playtest'
  if (task.status === 'blocked' || task.status === 'paused') return task.status
  return 'approval'
}

const copy: Record<Category, [string, string]> = {
  question: ['Answer', 'Waiting for your answer'],
  blocked: ['Review blocker', 'Work is blocked'],
  approval: ['Review for approval', 'Approval needed'],
  playtest: ['Open playtest', 'Ready for playtesting'],
  paused: ['Resume task', 'Work is paused'],
  art: ['Review artwork', 'Artwork pending'],
  audio: ['Review audio', 'Audio batch pending']
}

export function inbox(tasks: Source[], audio: AudioItem[], project: string, filter: Filter, art: AudioItem[]=[]): Item[] {
  const items: Item[] = []
  function add(row: Source | AudioItem, category: Category, detail?: string) {
    if ((project && row.project !== project) || (filter !== 'all' && filter !== category)) return
    const { id, title, owner, updated } = row
    const [action, fallback] = copy[category]
    items.push({ id, project: row.project, title, owner, updated, category, action, reason: detail?.trim() || fallback })
  }
  for (const task of latest(tasks)) {
    const category = classify(task)
    if (category) add(task, category, task.reason.trim() || (task.dependency ? 'Waiting on a dependency' : ''))
  }
  for (const batch of latest(audio)) {
    if (batch.pending) add(batch, 'audio')
  }
  for (const batch of latest(art)) if(batch.pending) add(batch,'art')
  return items.sort((a, b) => rank[a.category] - rank[b.category] || b.updated - a.updated)
}
