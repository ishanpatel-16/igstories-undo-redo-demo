import type { EditDoc, EditEvent } from './EditEvent'

const DEFAULT_LIMIT = 100

type UndoRedoStackOptions = {
  /** Most edits kept; the oldest fall off so memory stays bounded. */
  limit?: number
}

/**
 * The undo stack and the redo stack.
 *
 * Undo moves the newest edit from the undo stack to the redo stack; redo moves it back.
 * A new edit clears the redo stack, so history stays linear, as in most editors.
 */
export class UndoRedoStack<D extends EditDoc = EditDoc> {
  private undoStack: EditEvent<D>[] = []
  private redoStack: EditEvent<D>[] = []
  private readonly limit: number

  constructor({ limit = DEFAULT_LIMIT }: UndoRedoStackOptions = {}) {
    this.limit = limit
  }

  push(edit: EditEvent<D>): void {
    this.undoStack.push(edit)
    if (this.undoStack.length > this.limit) this.undoStack.shift()
    this.redoStack = []
  }

  /** Moves the newest edit to the redo stack. The caller applies `edit.before`. */
  undo(): EditEvent<D> | undefined {
    const edit = this.undoStack.pop()
    if (edit) this.redoStack.push(edit)
    return edit
  }

  /** Moves the newest undone edit back to the undo stack. The caller applies `edit.after`. */
  redo(): EditEvent<D> | undefined {
    const edit = this.redoStack.pop()
    if (edit) this.undoStack.push(edit)
    return edit
  }

  get canUndo(): boolean {
    return this.undoStack.length > 0
  }

  get canRedo(): boolean {
    return this.redoStack.length > 0
  }

  /** The edit undo would reverse, for labels like "Undo: Move poll". */
  get nextUndo(): EditEvent<D> | undefined {
    return this.undoStack[this.undoStack.length - 1]
  }

  get nextRedo(): EditEvent<D> | undefined {
    return this.redoStack[this.redoStack.length - 1]
  }
}
