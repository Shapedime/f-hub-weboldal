export interface ShopItem {
  id: string
  game: 'reflex' | 'drop' | 'memory'
  name: string
  icon: string
  price: number
  description: string
  ownedAt: number | null
}

export const arcadeNames: Record<ShopItem['game'], string> = {
  reflex: 'Reflex Pulse',
  drop: 'Dime Drop',
  memory: 'Shape Memory',
}
