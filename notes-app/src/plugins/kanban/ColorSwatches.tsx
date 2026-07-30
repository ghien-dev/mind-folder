import { KANBAN_COLORS } from './colors'

export function ColorSwatches({
  value,
  onChange,
}: {
  value?: string
  onChange: (color: string | undefined) => void
}) {
  return (
    <div className="kanban-swatches">
      <button
        type="button"
        className={`kanban-swatch kanban-swatch-none${!value ? ' selected' : ''}`}
        title="Không màu"
        onClick={() => onChange(undefined)}
      >
        ×
      </button>
      {KANBAN_COLORS.map((c) => (
        <button
          key={c}
          type="button"
          className={`kanban-swatch${value === c ? ' selected' : ''}`}
          style={{ background: c }}
          title={c}
          onClick={() => onChange(c)}
        />
      ))}
    </div>
  )
}
