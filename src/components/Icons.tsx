import type { SVGProps } from 'react'

const paths: Record<string, string> = {
  home: 'M3 11.5 12 4l9 7.5M5.5 9.5V20h13V9.5M10 20v-5.5h4V20',
  games: 'M7 9h4M9 7v4M15.5 9.5h.01M17.5 11.5h.01M6.5 5h11a4 4 0 0 1 3.9 4.9l-1.3 6A3 3 0 0 1 17.2 18a3 3 0 0 1-2.6-1.5L13.8 15h-3.6l-.8 1.5A3 3 0 0 1 6.8 18a3 3 0 0 1-2.9-2.1l-1.3-6A4 4 0 0 1 6.5 5Z',
  casino: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18Zm0 4.5a4.5 4.5 0 1 0 0 9 4.5 4.5 0 0 0 0-9ZM12 3v4.5M12 16.5V21M3 12h4.5M16.5 12H21M5.6 5.6l3.2 3.2M15.2 15.2l3.2 3.2M18.4 5.6l-3.2 3.2M8.8 15.2l-3.2 3.2',
  code: 'm8 8-4 4 4 4M16 8l4 4-4 4M13.5 5l-3 14',
  chat: 'M4 5.5h16v10H9.5L5 19.5v-4H4z M8 9.5h8M8 12.5h5',
  trophy: 'M8 4h8v5a4 4 0 0 1-8 0V4ZM8 6H4.5a3 3 0 0 0 3.5 4M16 6h3.5a3 3 0 0 1-3.5 4M12 13v4M8.5 20h7M10 17h4',
  user: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM4.5 20a7.5 7.5 0 0 1 15 0',
  shield: 'M12 3 5 6v5.5c0 4.3 3 8 7 9.5 4-1.5 7-5.2 7-9.5V6l-7-3ZM9 12l2 2 4-4',
  bell: 'M6 16.5V11a6 6 0 1 1 12 0v5.5l1.5 1.5h-15L6 16.5ZM10 20.5a2.2 2.2 0 0 0 4 0',
  gift: 'M4 10h16v10H4zM3 7h18v3H3zM12 7v13M12 7c-1-3-5-4.5-5.5-2S10 7 12 7Zm0 0c1-3 5-4.5 5.5-2S14 7 12 7Z',
  shop: 'M5 8h14l1.5 12h-17L5 8Zm4 2V6a3 3 0 0 1 6 0v4',
  logout: 'M14 4h5v16h-5M10 8l-4 4 4 4M6 12h10',
  send: 'M4 12 20 4l-6 16-3-7-7-1Z',
  play: 'M8 5.5v13l10-6.5z',
  close: 'M6 6l12 12M18 6 6 18',
  check: 'm5 12.5 4.5 4.5L19 7',
  lock: 'M6.5 10.5h11v9.5h-11zM8.5 10.5V8a3.5 3.5 0 0 1 7 0v2.5',
  spark: 'M12 3v4M12 17v4M3 12h4M17 12h4M6 6l2.5 2.5M15.5 15.5 18 18M18 6l-2.5 2.5M8.5 15.5 6 18',
  menu: 'M4 7h16M4 12h16M4 17h16',
  trash: 'M5 7h14M9 7V4.5h6V7M7 7l1 13h8l1-13',
  camera: 'M4 8h4l1.5-2.5h5L16 8h4v11H4zM12 17a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7Z',
  undo: 'M9 8 4.5 12 9 16M5 12h9a5 5 0 0 1 0 10h-2',
  refresh: 'M19.5 12a7.5 7.5 0 1 1-2.2-5.3M19.5 4.5v4h-4',
  info: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18ZM12 11v5.5M12 7.5h.01',
  coins: 'M9 9.5c3.6 0 6.5-1.3 6.5-3S12.6 3.5 9 3.5 2.5 4.8 2.5 6.5s2.9 3 6.5 3ZM2.5 6.5v5c0 1.7 2.9 3 6.5 3M2.5 11.5v5c0 1.7 2.9 3 6.5 3M15 12.5c3.6 0 6.5-1.3 6.5-3M8.5 14.5v5c0 1.7 2.9 3 6.5 3s6.5-1.3 6.5-3v-10',
  bolt: 'M13 3 5 13.5h6L10 21l8-10.5h-6L13 3Z',
}

export type IconName = keyof typeof paths

export function Icon({ name, size = 20, ...props }: { name: IconName; size?: number } & SVGProps<SVGSVGElement>) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"
      strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...props}>
      <path d={paths[name]} />
    </svg>
  )
}
