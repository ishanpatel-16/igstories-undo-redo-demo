// Shapes returned by the Django API (subset of Instagram's private API objects).

export interface ImageCandidate {
  width: number
  height: number
  url: string
}

export interface IGUser {
  pk: number
  pk_id: string
  id: string
  username: string
  full_name: string
  is_private: boolean
  is_verified: boolean
  profile_pic_url: string
  hd_profile_pic_url_info: ImageCandidate
}

export interface StickerBox {
  x: number // centre, 0..1 of story width
  y: number // centre, 0..1 of story height
  w: number
  h: number
}

export interface TextSticker extends StickerBox {
  text: string
}

export interface RelatedLink {
  id: string
  url: string
  source: 'sticker'
  visible: boolean
  display_url: string
  label: string // text sticker / OCR / poster's edit; may be empty
  label_source: string // text_sticker | ocr | user | user_link_only | custom | none
  box?: StickerBox | null // visible sticker placement
  title: string // page title from link metadata, may be empty
  description: string
  site_name: string
  thumbnail: ImageCandidate | null
  shim_url: string // open through the link shim, never the raw URL
}

export interface StoryItem {
  id: string // "<media_pk>_<owner_pk>"
  pk: number
  media_type: 1 | 2
  taken_at: number
  expiring_at: number
  original_width: number
  original_height: number
  image_versions2: { candidates: ImageCandidate[] }
  preview: string
  user: IGUser
  audience: 'default' | 'besties'
  story_duration_ms: number
  has_liked?: boolean
  viewer_has_seen?: boolean
  story_music_stickers: { music_asset_info: { title: string; display_artist: string } }[]
  story_locations: { x: number; y: number; width: number; height: number; location: { name: string } }[]
  reel_mentions: { x: number; y: number; user: { username: string } }[]
  related_links?: RelatedLink[]
  story_text_stickers?: TextSticker[]
  story_creator?: import('../creator/creatorData').CreatorDoc
}

export interface Reel {
  id: number
  reel_type: string
  latest_reel_media: number
  expiring_at: number
  seen: number
  media_count: number
  media_ids: number[]
  has_besties_media: boolean
  ranked_position: number
  user: IGUser
  items?: StoryItem[]
}

export interface ReelsTrayResponse {
  tray: Reel[]
  story_ranking_token: string
  status: string
}

export interface ReelsMediaResponse {
  reels: Record<string, Reel>
  status: string
}

export interface FeedMedia {
  id: string
  pk: number
  taken_at: number
  original_width: number
  original_height: number
  image_versions2: { candidates: ImageCandidate[] }
  preview: string
  user: IGUser
  caption: { text: string }
  like_count: number
  comment_count: number
  reshare_count: number
}

export interface TimelineResponse {
  feed_items: { media_or_ad: FeedMedia }[]
}

export interface SuggestedResponse {
  suggested_users: { user: IGUser; social_context: string }[]
}
