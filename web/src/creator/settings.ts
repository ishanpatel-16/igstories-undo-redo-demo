// Camera / story settings (Camera settings screen). Kept for the session, like the app's local prefs.
import { useSyncExternalStore } from 'react'

export interface CreatorSettings {
  defaultFront: boolean
  toolsSide: 'left' | 'right'
  cameraRoll: boolean
  hideFrom: string[]
  closeFriends: string[]
  replies: 'everyone' | 'following' | 'off'
  comments: 'everyone' | 'following' | 'off'
  saveToRoll: boolean
  saveToArchive: boolean
  allowMessageShares: boolean
  shareToOtherApps: boolean
  reelsDefaultDuration: 15 | 30 | 60
  liveRequests: boolean
}

let state: CreatorSettings = {
  defaultFront: true,
  toolsSide: 'left',
  cameraRoll: false,
  hideFrom: [],
  closeFriends: [],
  replies: 'everyone',
  comments: 'everyone',
  saveToRoll: false,
  saveToArchive: true,
  allowMessageShares: true,
  shareToOtherApps: true,
  reelsDefaultDuration: 30,
  liveRequests: true,
}
const subs = new Set<() => void>()

export const creatorSettings = {
  get: () => state,
  set(p: Partial<CreatorSettings>) {
    state = { ...state, ...p }
    subs.forEach((f) => f())
  },
  subscribe(f: () => void) {
    subs.add(f)
    return () => subs.delete(f)
  },
}

export const useCreatorSettings = () => useSyncExternalStore(creatorSettings.subscribe, creatorSettings.get)
