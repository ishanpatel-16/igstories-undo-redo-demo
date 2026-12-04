import { EditEvent, type DescribeEdit, type EditDoc } from './EditEvent'
import { UndoRedoStack } from './UndoRedoStack'

type EditRecorderOptions<D extends EditDoc> = {
  describe?: DescribeEdit<D>
  /** Clock for edit times; injectable so tests do not depend on real time. */
  now?: () => number
}

/**
 * Turns the editor's state snapshots into edits on an UndoRedoStack.
 *
 * The editor hands over every new snapshot and the recorder works out what changed, so no edit
 * site has to remember to record itself. While paused (a finger is on a sticker) nothing is
 * recorded; the net change lands as one edit on release, so a whole drag is one undo step.
 */
export class EditRecorder<D extends EditDoc> {
  readonly stack = new UndoRedoStack<D>()
  /** The last snapshot recorded (or restored by undo / redo); new edits are measured from it. */
  private baseline: D
  private gestureInProgress = false
  private readonly describe?: DescribeEdit<D>
  private readonly now: () => number

  constructor(initial: D, { describe, now = Date.now }: EditRecorderOptions<D> = {}) {
    this.baseline = initial
    this.describe = describe
    this.now = now
  }

  /** Records the change from the baseline to `doc`. Returns true when an edit was recorded. */
  observe(doc: D, paused = false): boolean {
    if (paused) {
      this.gestureInProgress = true
      return false
    }
    const edit = EditEvent.between(this.baseline, doc, { describe: this.describe, at: this.now() })
    const endsGesture = this.gestureInProgress
    this.baseline = doc
    this.gestureInProgress = false
    if (!edit) return false

    // A finished gesture is a complete step: the next one must not merge into it.
    this.stack.push(endsGesture ? edit.withoutMergeKey() : edit)
    return true
  }

  /** Reverses the newest edit. The caller must apply the returned `edit.before` to its state. */
  undo(): EditEvent<D> | undefined {
    const edit = this.stack.undo()
    if (edit) this.moveBaseline(edit.before)
    return edit
  }

  /** Re-applies the newest undone edit. The caller must apply the returned `edit.after`. */
  redo(): EditEvent<D> | undefined {
    const edit = this.stack.redo()
    if (edit) this.moveBaseline(edit.after)
    return edit
  }

  // Moving the baseline before the caller applies the patch means the resulting state change is
  // not observed as a new edit, which would record the undo itself and clear the redo stack.
  private moveBaseline(patch: Partial<D>): void {
    this.baseline = { ...this.baseline, ...patch }
  }
}
