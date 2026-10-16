export const platformNavigation = [
  { href: '/discover', label: 'Discover', description: 'Миры и каталог NEXUS' },
  { href: '/community', label: 'Community', description: 'Хроника и сообщества игроков' },
  { href: '/creator', label: 'Creator', description: 'Авторы, Studio и Academy' },
  { href: '/projects', label: 'Projects', description: 'Проекты экосистемы' },
] as const;
export const navigationDestinations = [
  ...platformNavigation,
  { href: '/world', label: 'Атлас мира', description: 'Регионы и ландшафты' },
  { href: '/nations', label: 'Государства', description: 'Поселения игроков' },
  { href: '/chronicle', label: 'Хроника', description: 'Истории сообщества' },
  { href: '/creators', label: 'Авторы', description: 'Команда NEXUS' },
  { href: '/download', label: 'Лаунчер', description: 'Установка NEXUS' },
] as const;
