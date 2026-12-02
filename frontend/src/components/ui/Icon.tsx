const paths = {
  home: 'M3 10 12 3l9 7v10H3z M9 20v-6h6v6',
  grid: 'M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z',
  calendar: 'M4 5h16v16H4z M8 3v4m8-4v4M4 10h16',
  car: 'M5 10 7 5h10l2 5m-14 0h14l2 3v5H3v-5z M5 18v2m14-2v2M7 14h2m6 0h2',
  file: 'M6 3h8l4 4v14H6z M14 3v5h4M9 12h6m-6 4h6',
  user: 'M16 8a4 4 0 1 1-8 0 4 4 0 0 1 8 0ZM4 21v-2a8 8 0 0 1 16 0v2',
  tool: 'M14 7 9 2a7 7 0 0 0 8 9l4 4a3 3 0 0 1-4 4l-4-4a7 7 0 0 0-9-8l5 5z',
  arrow: 'M4 12h16m-7-7 7 7-7 7',
  menu: 'M4 6h16M4 12h16M4 18h16',
  close: 'm6 6 12 12M18 6 6 18',
  exit: 'M10 4H4v16h6m4-13 5 5-5 5m-5-5h10',
} as const;

export type IconName = keyof typeof paths;
export default function Icon({ name }: { name: IconName }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={paths[name]} />
    </svg>
  );
}
