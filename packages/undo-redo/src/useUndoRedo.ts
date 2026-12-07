import { useCallback, useEffect, useState } from 'react'
import type { DescribeEdit, EditDoc } from './EditEvent'
import { EditRecorder } from './EditRecorder'

type UseUndoRedoOptions<D extends EditDoc> = {
  /** Names each edit. Read once, when the editor mounts. */
  describe?: DescribeEdit<D>
  /** True during a gesture or a preview; its net change is recorded when it ends. */
  paused?: boolean
}

/**
 * Undo and redo for a React (or React Native) editor.
 *
 * @param doc   the editor's current state, assembled from its fields on every render
 * @param apply writes a patch of fields back to that state; keep it stable (useCallback)
 */
export function useUndoRedo<D extends EditDoc>(doc: D, apply: (patch: Partial<D>) => void, options: UseUndoRedoOptions<D> = {}) {
  const { describe, paused = false } = options
  const [recorder] = useState(() => new EditRecorder(doc, { describe }))
  // The recorder mutates in place, so a revision counter is what re-renders the buttons.
  const [, setRevision] = useState(0)

  useEffect(() => {
    if (recorder.observe(doc, paused)) setRevision((revision) => revision + 1)
  }, [recorder, doc, paused])

  const undo = useCallback(() => {
    const edit = recorder.undo()
    if (!edit) return
    apply(edit.before)
    setRevision((revision) => revision + 1)
  }, [recorder, apply])

  const redo = useCallback(() => {
    const edit = recorder.redo()
    if (!edit) return
    apply(edit.after)
    setRevision((revision) => revision + 1)
  }, [recorder, apply])

  const { canUndo, canRedo, nextUndo, nextRedo } = recorder.stack
  return { undo, redo, canUndo, canRedo, nextUndo, nextRedo }
}
