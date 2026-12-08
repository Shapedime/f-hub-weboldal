export type ShopSlot = 'companion' | 'object'
export type ShopItemId = 'mogyoro' | 'volley-ball' | 'star-lamp' | 'beach-trophy'

export type Equipment = Record<ShopSlot, ShopItemId | null>

export interface ShopItem {
  id: ShopItemId
  slot: ShopSlot
  name: string
  price: number
  description: string
  ownedAt: number | null
}

export interface ShopState { items: ShopItem[]; equipment: Equipment }
