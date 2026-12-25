interface StandbyProps {
  note: string
  action: string
  onAction: () => void
}

export function Standby({ note, action, onAction }: StandbyProps) {
  return (
    <div className="standby" role="alert">
      <h1 className="standby-title">TECHNICAL DIFFICULTIES</h1>
      <p className="standby-note">{note}</p>
      <button type="button" className="fx-btn" onClick={onAction}>
        {action}
      </button>
    </div>
  )
}
