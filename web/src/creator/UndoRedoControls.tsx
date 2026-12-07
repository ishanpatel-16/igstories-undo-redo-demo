// The story editor's undo / redo UI. The stacks themselves live in @stories/undo-redo.

import { useEffect, useRef } from 'react'
import { RedoIcon, UndoIcon } from '../components/Icons'

/** Keep in sync with the fade-out delay of .ct-deleted in creator.css. */
const DELETED_TOAST_MS = 4000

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

/**
 * "Deleted · Undo", shown after a sticker is dropped on the trash: the edit people most often
 * make by accident, so the way back appears right where it happened.
 */
export function DeletedToast({ onUndo, onExpire }: { onUndo: () => void; onExpire: () => void }) {
  // The timer runs once per toast; a new onExpire from a re-render must not restart it.
  const expire = useRef(onExpire)
  useEffect(() => {
    expire.current = onExpire
  })
  useEffect(() => {
    const timer = window.setTimeout(() => expire.current(), DELETED_TOAST_MS)
    return () => window.clearTimeout(timer)
  }, [])

  return (
    <div className="ct-deleted" role="status">
      Deleted<button onClick={onUndo}>Undo</button>
    </div>
  )
}

function actionLabel(action: 'Undo' | 'Redo', edit: { label: string } | undefined): string {
  return edit ? `${action}: ${edit.label}` : `Nothing to ${action.toLowerCase()}`
}
