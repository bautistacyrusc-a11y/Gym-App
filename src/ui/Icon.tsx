const PATHS = {
  today: 'M4 6h16v14H4zM4 10h16M8 3v5M16 3v5',
  train: 'M3 9v6M6 6v12M18 6v12M21 9v6M6 12h12',
  settings:
    'M12 15.2a3.2 3.2 0 1 0 0-6.4 3.2 3.2 0 0 0 0 6.4zM10.3 5.1L10.6 2.4L13.4 2.4L13.7 5.1L15.7 5.9L17.8 4.2L19.8 6.2L18.1 8.3L18.9 10.3L21.6 10.6L21.6 13.4L18.9 13.7L18.1 15.7L19.8 17.8L17.8 19.8L15.7 18.1L13.7 18.9L13.4 21.6L10.6 21.6L10.3 18.9L8.3 18.1L6.2 19.8L4.2 17.8L5.9 15.7L5.1 13.7L2.4 13.4L2.4 10.6L5.1 10.3L5.9 8.3L4.2 6.2L6.2 4.2L8.3 5.9z',
  back: 'M15 5l-7 7 7 7',
  next: 'M3 12h17M14 5.5l6.5 6.5-6.5 6.5',
  check: 'M5 12.5l4.5 4.5L19 7.5',
  cross: 'M6 6l12 12M18 6L6 18',
  more: 'M5 12h.01M12 12h.01M19 12h.01',
  plus: 'M12 5v14M5 12h14',
  turn: 'M4 12a8 4 0 0 1 16 0 8 4 0 0 1-9 3.9M14 13l-3 3 3 3',
  down: 'M6 9.5l6 6 6-6',
  move: 'M4 6h16v14H4zM8 3v5M16 3v5M8.5 14h7M12.5 11l3 3-3 3',
  play: 'M8 5.5v13l10.5-6.5z',
  body: 'M12 3l8 4.5v9L12 21l-8-4.5v-9zM4 7.5l8 4.5 8-4.5M12 12v9',
  chart: 'M4 4v16h16M9 16v-4M13 16V8M17 16v-6',
  plate: 'M12 4a8 8 0 1 0 8 8h-8zM15 3.5A6.5 6.5 0 0 1 20.500 9H15z',
  layers: 'M12 4l8 4-8 4-8-4zM4 12l8 4 8-4M4 16l8 4 8-4',
  search: 'M10.5 17a6.5 6.5 0 1 0 0-13 6.5 6.5 0 0 0 0 13zM15.5 15.5L20 20',
  before: 'M18 5.5v13L8.5 12zM6 5.5v13',
  after: 'M6 5.5v13l9.5-6.5zM18 5.5v13',
  pause: 'M8.5 6v12M15.5 6v12',
  clock: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 7v5l3.500 2',
  home: 'M4 11l8-7 8 7v9h-5.500v-6h-5v6H4z',
  moon: 'M19.500 14.500A8 8 0 1 1 9.500 4.500a6.500 6.500 0 0 0 10 10z',
  alert: 'M12 4l9 16H3zM12 10v4.500M12 17.500h.01',
  tools: 'M5 3h14v18H5zM8 6.500h8v3H8zM8.500 13.500h.01M12 13.500h.01M15.500 13.500h.01M8.500 17h.01M12 17h.01M15.500 17h.01',
  bell: 'M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15zM10 21h4',
  expand: 'M14 4h6v6M10 20H4v-6M20 4l-7 7M4 20l7-7',
  shrink: 'M20 10h-6V4M4 14h6v6M14 10l7-7M10 14l-7 7',
  crop: 'M7 2v15h15M2 7h15v15',
  text: 'M5 7V4h14v3M12 4v16M9 20h6',
  music: 'M9 18V5l11-2v13M9 18a3 3 0 1 1-6 0 3 3 0 0 1 6 0zM20 16a3 3 0 1 1-6 0 3 3 0 0 1 6 0z',
  chat: 'M4 5h16v11H10l-5 4v-4H4z',
  camera: 'M3 7h4l2-3h6l2 3h4v13H3zM12 17a4 4 0 1 0 0-8 4 4 0 0 0 0 8z',
  sound: 'M4 9v6h4l5 4V5L8 9zM16.5 8.5a5 5 0 0 1 0 7M19 6a8.5 8.5 0 0 1 0 12',
  silent: 'M4 9v6h4l5 4V5L8 9zM16.5 9.5l5 5M21.5 9.5l-5 5',
  people:
    'M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM2.5 20c0-4 3-6 6.5-6s6.5 2 6.5 6M16 4.5a3.5 3.5 0 0 1 0 6.5M18 14.5c2.2.9 3.5 2.8 3.5 5.5',
  minus: 'M5 12h14',
  menu: 'M4 7h16M4 12h16M4 17h16',
  bin: 'M4 7h16M9 7V4h6v3M6.5 7l1 13h9l1-13M10 11v5.5M14 11v5.5',
  muted: 'M6 16V11a6 6 0 0 1 9-5.2M18 11v5l1.5 2h-15M4 4l16 16',
} as const

export type IconName = keyof typeof PATHS
export function Icon({ name, size = 22 }: { name: IconName; size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={name === 'more' ? 3 : 1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={PATHS[name]} />
    </svg>
  )
}
