# Undo / redo for the Stories editor

A concept: undo and redo in the story editor, so an accidental drag to the trash (or any other
edit) is one tap to get back. It is built and running on iOS, Android and web.

> Independent concept project. Not affiliated with or endorsed by Instagram or Meta.

## Where to look

**The feature is [`packages/undo-redo`](packages/undo-redo).** Everything else is a working Stories app to try it in.

| File | What it does |
|---|---|
| [`UndoRedoStack.ts`](packages/undo-redo/src/UndoRedoStack.ts) | **Start here.** The undo stack and the redo stack. |
| [`EditEvent.ts`](packages/undo-redo/src/EditEvent.ts) | One reversible edit: the fields it changed, before and after. |
| [`EditRecorder.ts`](packages/undo-redo/src/EditRecorder.ts) | Turns editor state into edits; a whole drag is one step. |
| [`storyEdits.ts`](packages/undo-redo/src/storyEdits.ts) | The story-specific part: labels like "Undo: Move poll". |
| [`useUndoRedo.ts`](packages/undo-redo/src/useUndoRedo.ts) | The React hook both apps use. |
| [`__tests__/`](packages/undo-redo/__tests__) | Jest tests for each of the above. |

The package is plain TypeScript with no platform code, so iOS, Android and web share it. Each app
only wires it in and draws the buttons:

- iOS and Android (React Native): [`StoryComposer.tsx`](mobile/src/components/StoryComposer.tsx), [`UndoRedoControls.tsx`](mobile/src/creator/UndoRedoControls.tsx)
- Web (React): [`StoryComposer.tsx`](web/src/components/StoryComposer.tsx), [`UndoRedoControls.tsx`](web/src/creator/UndoRedoControls.tsx)

## How it works

Story edits (text, stickers, drawings, music) are layers over the photo and are never baked in.
Each edit is saved as "these layers went from A to B" and pushed onto the **undo stack**. Undo pops
it, puts A back, and pushes it onto the **redo stack**. Redo does the reverse, and a new edit clears
the redo stack. Everything stays on the device, so the server is unchanged.

## Run it

```bash
cd packages/undo-redo && npm install && npm test   # the feature's tests
./start.sh                                         # API, media server, web (:5173), Metro (:8081)
```

- **Web:** http://localhost:5173
- **iOS:** `cd mobile/ios && pod install && cd .. && npx react-native run-ios`
- **Android:** `cd mobile && npx react-native run-android`, then run `./start.sh` again to set up `adb reverse`

```
packages/undo-redo/   the feature (shared TypeScript package)
mobile/               React Native app (iOS + Android), with Objective-C++ and Kotlin native modules
web/                  React web app, plus a standalone editor demo (demo.html)
backend/              Django API and media server the apps load stories from
```

Photo credits are in [CREDITS.md](CREDITS.md).
