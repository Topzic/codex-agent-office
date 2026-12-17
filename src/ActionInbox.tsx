import type { Filter, Props } from './inboxTypes'
import './actionInbox.css'

const categories: ReadonlyArray<[Filter, string]> = [
  ['all', 'All categories'],
  ['question', 'Questions'],
  ['blocked', 'Blocked'],
  ['approval', 'Approval'],
  ['playtest', 'Playtest'],
  ['paused', 'Paused'],
  ['audio', 'Audio'], ['art', 'Art']
]

export default function ActionInbox({ archived, onArchiveView, items, projects, project, filter, onProject, onFilter, onOpen }: Props) {
  const projectNames = new Map(projects.map(({ id, name }) => [id, name] as const))

  return (
    <section className="action-inbox" aria-label="Action Inbox">
      <header className="action-inbox__header">
        <h2>{archived?'Archived actions':'Needs your attention'}</h2>
        <span role="status">{items.length} {items.length === 1 ? 'result' : 'results'}</span>
      </header>
      <div className="action-inbox__filters">
        <label>
          Project
          <select value={project} onChange={event => onProject(event.currentTarget.value)}>
            <option value="">All projects</option>
            {projects.map(({ id, name }) => (
              <option key={id} value={id}>{name}</option>
            ))}
          </select>
        </label>
        <label>
          Category
          <select value={filter} onChange={event => onFilter(event.currentTarget.value as Filter)}>
            {categories.map(([value, label]) => (
              <option key={value} value={value}>{label}</option>
            ))}
          </select>
        </label>
        <div className="inbox-view" role="group" aria-label="Inbox view">
          <button type="button" aria-pressed={!archived} onClick={()=>onArchiveView(false)}>Active</button>
          <button type="button" aria-pressed={archived} onClick={()=>onArchiveView(true)}>Archived</button>
        </div>
      </div>
      {items.length === 0 ? (
        <p className="action-inbox__empty">No actions match these filters.</p>
      ) : (
        <ul className="action-inbox__list">
          {items.map(item => (
            <li key={JSON.stringify([item.project, item.category, item.id])}>
              <button type="button" className="action-inbox__item" onClick={() => onOpen(item)}>
                <span className="action-inbox__category">{item.category}</span>
                <strong>{item.title}</strong>
                <span className="action-inbox__meta">
                  {projectNames.get(item.project) ?? item.project} · {item.owner}
                </span>
                <span>{item.reason}</span>
                <span className="action-inbox__action">{archived?'Unarchive':item.action} <span aria-hidden="true">→</span></span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
