export interface GameEntry {
  id: string
  name: string
  tagline: string
  description: string
  href: string
  art: string
  tags: string[]
  reward?: string
  external?: boolean
}

export const games: GameEntry[] = [
  {
    id: 'beach-volley',
    name: 'Beach Volley',
    tagline: '3D strandröplabda',
    description: 'Ötfejezetes sztori, szabad gyakorlás és privát online meccsek akár négy játékossal.',
    href: 'beach-volley/',
    art: 'beach-volley-cover.png',
    tags: ['3D', 'Online', 'Unity'],
    external: true,
  },
  {
    id: 'reflex',
    name: 'Reflex Pulse',
    tagline: 'Kattints, mielőtt elhalványul',
    description: '30 másodperc, felvillanó neoncélpontok. Minél gyorsabb vagy, annál több Dime.',
    href: '#/jatekok/reflex',
    art: 'reflex',
    tags: ['Reflex', '30 mp'],
    reward: 'max. 120 ◆ / kör',
  },
  {
    id: 'drop',
    name: 'Dime Drop',
    tagline: 'Kerüld a blokkokat, gyűjtsd a Dime-ot',
    description: 'Egyre gyorsabban hulló akadályok. Csússz balra-jobbra, és szedd össze az aranyat.',
    href: '#/jatekok/drop',
    art: 'drop',
    tags: ['Ügyesség', 'Végtelen'],
    reward: 'max. 150 ◆ / kör',
  },
  {
    id: 'memory',
    name: 'Shape Memory',
    tagline: 'Illusztrált párok három szinten',
    description: 'Jegyezd meg a strand, a sport és a nyár kártyáit. Szintenként egyre több pár vár.',
    href: '#/jatekok/memory',
    art: 'memory',
    tags: ['Memória', 'Logika'],
    reward: 'max. 120 ◆ / kör',
  },
]
