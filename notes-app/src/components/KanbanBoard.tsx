import { useLayoutEffect, useRef, useState } from 'react'
import type { KanbanCard, KanbanColumn } from '../plugins/kanban/parse'
import { EdMenuItem, EdMenuSep } from './editor/Toolbar'
import { ColorSwatches } from '../plugins/kanban/ColorSwatches'
import { CardEditModal } from '../plugins/kanban/CardEditModal'

interface KanbanBoardProps {
  columns: KanbanColumn[]
  onChange?: (columns: KanbanColumn[]) => void
  readOnly?: boolean
}

type CardRef = { col: number; card: number }

export function KanbanBoard({ columns, onChange, readOnly = false }: KanbanBoardProps) {
  const dragFrom = useRef<{ col: number; card: number } | null>(null)
  const [cardMenu, setCardMenu] = useState<CardRef | null>(null)
  const [colMenu, setColMenu] = useState<number | null>(null)
  const [editingCard, setEditingCard] = useState<CardRef | null>(null)
  const [titleEdit, setTitleEdit] = useState<CardRef | null>(null)
  const [titleDraft, setTitleDraft] = useState('')

  const update = (next: KanbanColumn[]) => onChange?.(next)

  const clone = () =>
    columns.map((c) => ({ title: c.title, color: c.color, cards: c.cards.map((k) => ({ ...k })) }))

  const moveCard = (fromCol: number, fromCard: number, toCol: number, toCard?: number) => {
    const next = clone()
    const [card] = next[fromCol].cards.splice(fromCard, 1)
    const dest = next[toCol].cards
    dest.splice(toCard ?? dest.length, 0, card)
    update(next)
  }

  const moveWithinColumn = (ci: number, ki: number, toEnd: boolean) => {
    const next = clone()
    const cards = next[ci].cards
    const [card] = cards.splice(ki, 1)
    cards.splice(toEnd ? cards.length : 0, 0, card)
    update(next)
  }

  const duplicateCard = (ci: number, ki: number) => {
    const next = clone()
    next[ci].cards.splice(ki + 1, 0, { ...next[ci].cards[ki] })
    update(next)
  }

  const saveCard = (ci: number, ki: number, updated: KanbanCard) => {
    const next = clone()
    next[ci].cards[ki] = updated
    update(next)
  }

  const duplicateColumn = (ci: number) => {
    const next = clone()
    const original = next[ci]
    next.splice(ci + 1, 0, {
      title: original.title,
      color: original.color,
      cards: original.cards.map((k) => ({ ...k })),
    })
    update(next)
  }

  const setColumnColor = (ci: number, color: string | undefined) => {
    const next = clone()
    next[ci].color = color
    update(next)
  }

  const editingCardData =
    editingCard && columns[editingCard.col] ? columns[editingCard.col].cards[editingCard.card] : null

  return (
    <div className="kanban-board">
      {columns.map((col, ci) => (
        <div
          key={ci}
          className="kanban-column"
          style={col.color ? { borderTopColor: col.color } : undefined}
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
              <input
                className="kanban-column-title"
                value={col.title}
                onChange={(e) => {
                  const next = clone()
                  next[ci].title = e.target.value
                  update(next)
                }}
                onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
              />
            )}
            <span className="kanban-count">{col.cards.length}</span>
            {!readOnly && (
              <div className="ed-menu-wrap">
                <button
                  type="button"
                  className="icon-btn"
                  title="Tuỳ chọn cột"
                  onClick={() => setColMenu(colMenu === ci ? null : ci)}
                >
                  ⋯
                </button>
                {colMenu === ci && (
                  <>
                    <div className="ed-menu-overlay" onClick={() => setColMenu(null)} />
                    <div className="ed-menu align-right" role="menu">
                      <EdMenuItem
                        onClick={() => {
                          duplicateColumn(ci)
                          setColMenu(null)
                        }}
                      >
                        Nhân bản
                      </EdMenuItem>
                      <EdMenuItem
                        danger
                        onClick={() => {
                          if (col.cards.length > 0 && !confirm(`Xoá cột «${col.title}» và ${col.cards.length} thẻ?`)) {
                            return
                          }
                          update(clone().filter((_, i) => i !== ci))
                          setColMenu(null)
                        }}
                      >
                        Xóa
                      </EdMenuItem>
                      <EdMenuSep />
                      <div className="kanban-menu-color-label">Color</div>
                      <ColorSwatches value={col.color} onChange={(c) => setColumnColor(ci, c)} />
                    </div>
                  </>
                )}
              </div>
            )}
          </div>
          <div className="kanban-cards">
            {col.cards.map((card, ki) => {
              const menuOpen = cardMenu?.col === ci && cardMenu.card === ki
              return (
                <div
                  key={ki}
                  className={`kanban-card${card.done ? ' done' : ''}`}
                  style={card.color ? { borderBottomColor: card.color } : undefined}
                  draggable={!readOnly}
                  onDragStart={() => (dragFrom.current = { col: ci, card: ki })}
                >
                  <div className="kanban-card-main">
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
                    <div className="kanban-card-body">
                      {!readOnly && titleEdit?.col === ci && titleEdit.card === ki ? (
                        <TitleEditBox
                          value={titleDraft}
                          onChange={setTitleDraft}
                          onCommit={() => {
                            const t = titleDraft.trim()
                            if (t) {
                              const next = clone()
                              next[ci].cards[ki].text = t
                              update(next)
                            }
                            setTitleEdit(null)
                          }}
                          onCancel={() => setTitleEdit(null)}
                        />
                      ) : (
                        <span
                          className="kanban-card-text"
                          onDoubleClick={() => {
                            if (readOnly) return
                            setTitleDraft(card.text)
                            setTitleEdit({ col: ci, card: ki })
                          }}
                        >
                          {card.text}
                        </span>
                      )}
                      {card.tag && <span className="kanban-card-tag">#{card.tag}</span>}
                    </div>
                    {!readOnly && (
                      <div className="ed-menu-wrap">
                        <button
                          type="button"
                          className="icon-btn kanban-card-edit-btn"
                          title="Tuỳ chọn thẻ"
                          onClick={() => setCardMenu(menuOpen ? null : { col: ci, card: ki })}
                        >
                          ✎
                        </button>
                        {menuOpen && (
                          <>
                            <div className="ed-menu-overlay" onClick={() => setCardMenu(null)} />
                            <div className="ed-menu align-right" role="menu">
                              <EdMenuItem
                                onClick={() => {
                                  moveWithinColumn(ci, ki, false)
                                  setCardMenu(null)
                                }}
                              >
                                Lên trên đầu
                              </EdMenuItem>
                              <EdMenuItem
                                onClick={() => {
                                  moveWithinColumn(ci, ki, true)
                                  setCardMenu(null)
                                }}
                              >
                                Xuống cuối
                              </EdMenuItem>
                              <EdMenuSep />
                              <EdMenuItem
                                onClick={() => {
                                  setEditingCard({ col: ci, card: ki })
                                  setCardMenu(null)
                                }}
                              >
                                Sửa
                              </EdMenuItem>
                              <EdMenuItem
                                onClick={() => {
                                  duplicateCard(ci, ki)
                                  setCardMenu(null)
                                }}
                              >
                                Duplicate
                              </EdMenuItem>
                              <EdMenuSep />
                              <EdMenuItem
                                danger
                                onClick={() => {
                                  const next = clone()
                                  next[ci].cards.splice(ki, 1)
                                  update(next)
                                  setCardMenu(null)
                                }}
                              >
                                Xóa
                              </EdMenuItem>
                            </div>
                          </>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              )
            })}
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

      {editingCard && editingCardData && (
        <CardEditModal
          card={editingCardData}
          onClose={() => setEditingCard(null)}
          onSave={(updated) => {
            saveCard(editingCard.col, editingCard.card, updated)
            setEditingCard(null)
          }}
        />
      )}
    </div>
  )
}

/** Textarea tự giãn cao theo số dòng đang hiện, để ô sửa khớp chiều cao với title đã xuống dòng */
function TitleEditBox({
  value,
  onChange,
  onCommit,
  onCancel,
}: {
  value: string
  onChange: (v: string) => void
  onCommit: () => void
  onCancel: () => void
}) {
  const ref = useRef<HTMLTextAreaElement>(null)

  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${el.scrollHeight}px`
  }, [value])

  return (
    <textarea
      ref={ref}
      className="kanban-card-edit-input"
      rows={1}
      autoFocus
      value={value}
      onFocus={(e) => e.currentTarget.select()}
      onChange={(e) => onChange(e.target.value)}
      onBlur={onCommit}
      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          e.preventDefault()
          e.currentTarget.blur()
        }
        if (e.key === 'Escape') onCancel()
      }}
    />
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
