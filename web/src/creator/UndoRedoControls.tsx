// The story editor's undo / redo UI. The stacks themselves live in @stories/undo-redo.

import { RedoIcon, UndoIcon } from '../components/Icons'

type UndoRedoState = {
  canUndo: boolean
  canRedo: boolean
  nextUndo?: { label: string }
  nextRedo?: { label: string }
  undo: () => void
  redo: () => void
}

/** The undo / redo pair at the bottom of the tool rail. Each button names the edit it reverses. */
export function UndoRedoButtons({ history }: { history: UndoRedoState }) {
  const undoLabel = actionLabel('Undo', history.nextUndo)
  const redoLabel = actionLabel('Redo', history.nextRedo)
  return (
    <div className="ct-history" role="group" aria-label="Undo and redo">
      <button disabled={!history.canUndo} onClick={history.undo} aria-label={undoLabel} title={undoLabel}>
        <UndoIcon />
      </button>
      <span className="ct-history-rule" />
      <button disabled={!history.canRedo} onClick={history.redo} aria-label={redoLabel} title={redoLabel}>
        <RedoIcon />
      </button>
    </div>
  )
}

function actionLabel(action: 'Undo' | 'Redo', edit: { label: string } | undefined): string {
  return edit ? `${action}: ${edit.label}` : `Nothing to ${action.toLowerCase()}`
}
