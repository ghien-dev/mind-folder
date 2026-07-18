import { useRef, useState } from 'react'
import type { KanbanColumn } from '../plugins/kanban/parse'

interface KanbanBoardProps {
  columns: KanbanColumn[]
  onChange?: (columns: KanbanColumn[]) => void
  readOnly?: boolean
}

export function KanbanBoard({ columns, onChange, readOnly = false }: KanbanBoardProps) {
  const dragFrom = useRef<{ col: number; card: number } | null>(null)

  const update = (next: KanbanColumn[]) => onChange?.(next)

  const clone = () => columns.map((c) => ({ title: c.title, cards: c.cards.map((k) => ({ ...k })) }))

  const moveCard = (fromCol: number, fromCard: number, toCol: number, toCard?: number) => {
    const next = clone()
    const [card] = next[fromCol].cards.splice(fromCard, 1)
    const dest = next[toCol].cards
    dest.splice(toCard ?? dest.length, 0, card)
    update(next)
  }

  return (
    <div className="kanban-board">
      {columns.map((col, ci) => (
        <div
          key={ci}
          className="kanban-column"
          onDragOver={(e) => !readOnly && e.preventDefault()}
          onDrop={() => {
            if (readOnly || !dragFrom.current) return
            moveCard(dragFrom.current.col, dragFrom.current.card, ci)
            dragFrom.current = null
          }}
        >
          <div className="kanban-column-header">
            {readOnly ? (
              <span className="kanban-column-title">{col.title}</span>
            ) : (
              <>
                <input
                  className="kanban-column-title"
                  value={col.title}
                  onChange={(e) => {
                    const next = clone()
                    next[ci].title = e.target.value
                    update(next)
                  }}
                />
                <button
                  className="icon-btn"
                  title="Xoá cột"
                  onClick={() => {
                    if (col.cards.length > 0 && !confirm(`Xoá cột «${col.title}» và ${col.cards.length} thẻ?`)) return
                    update(clone().filter((_, i) => i !== ci))
                  }}
                >
                  ×
                </button>
              </>
            )}
            <span className="kanban-count">{col.cards.length}</span>
          </div>
          <div className="kanban-cards">
            {col.cards.map((card, ki) => (
              <div
                key={ki}
                className={`kanban-card${card.done ? ' done' : ''}`}
                draggable={!readOnly}
                onDragStart={() => (dragFrom.current = { col: ci, card: ki })}
              >
                <label className="kanban-card-main">
                  <input
                    type="checkbox"
                    checked={card.done}
                    disabled={readOnly}
                    onChange={(e) => {
                      const next = clone()
                      next[ci].cards[ki].done = e.target.checked
                      update(next)
                    }}
                  />
                  <span>{card.text}</span>
                </label>
                {!readOnly && (
                  <div className="kanban-card-actions">
                    <button
                      className="icon-btn"
                      title="Chuyển sang cột trước"
                      disabled={ci === 0}
                      onClick={() => moveCard(ci, ki, ci - 1)}
                    >
                      ‹
                    </button>
                    <button
                      className="icon-btn"
                      title="Chuyển sang cột sau"
                      disabled={ci === columns.length - 1}
                      onClick={() => moveCard(ci, ki, ci + 1)}
                    >
                      ›
                    </button>
                    <button
                      className="icon-btn"
                      title="Xoá thẻ"
                      onClick={() => {
                        const next = clone()
                        next[ci].cards.splice(ki, 1)
                        update(next)
                      }}
                    >
                      ×
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
          {!readOnly && <AddCard onAdd={(text) => {
            const next = clone()
            next[ci].cards.push({ text, done: false })
            update(next)
          }} />}
        </div>
      ))}
      {!readOnly && (
        <button
          className="kanban-add-column"
          onClick={() => update([...clone(), { title: 'Cột mới', cards: [] }])}
        >
          + Thêm cột
        </button>
      )}
    </div>
  )
}

function AddCard({ onAdd }: { onAdd: (text: string) => void }) {
  const [text, setText] = useState('')
  const submit = () => {
    const t = text.trim()
    if (!t) return
    onAdd(t)
    setText('')
  }
  return (
    <div className="kanban-add-card">
      <input
        value={text}
        placeholder="+ Thêm thẻ"
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => e.key === 'Enter' && submit()}
        onBlur={submit}
      />
    </div>
  )
}
