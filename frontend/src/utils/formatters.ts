// Formats date into a user-friendly timestamp
export function formatMessageTime(dateString: string): string {
  const date = new Date(dateString);
  if (isNaN(date.getTime())) return '';

  const now = new Date();
  const isToday =
    date.getDate() === now.getDate() &&
    date.getMonth() === now.getMonth() &&
    date.getFullYear() === now.getFullYear();

  const isYesterday =
    date.getDate() === now.getDate() - 1 &&
    date.getMonth() === now.getMonth() &&
    date.getFullYear() === now.getFullYear();

  const hours = date.getHours().toString().padStart(2, '0');
  const minutes = date.getMinutes().toString().padStart(2, '0');

  if (isToday) {
    return `${hours}:${minutes}`;
  }

  if (isYesterday) {
    return `Вчера ${hours}:${minutes}`;
  }

  const day = date.getDate().toString().padStart(2, '0');
  const month = (date.getMonth() + 1).toString().padStart(2, '0');
  return `${day}.${month}.${date.getFullYear()}`;
}

// Generates 1-2 uppercase characters from name
export function getInitials(name?: string): string {
  if (!name) return '??';
  const clean = name.trim();
  if (clean.length === 1) return clean.toUpperCase();
  const parts = clean.split(/[ _-]/);
  if (parts.length > 1 && parts[1]) {
    return (parts[0][0] + parts[1][0]).toUpperCase();
  }
  return clean.slice(0, 2).toUpperCase();
}

// Deterministic avatar gradient color from username
// Telegram signature avatar colors (solid & gradients)
const TG_AVATAR_PALETTES = [
  { from: 'from-[#e17076]', to: 'to-[#d1545b]', bg: 'bg-[#e17076]', text: 'text-white' }, // Red
  { from: 'from-[#faa774]', to: 'to-[#f28f52]', bg: 'bg-[#faa774]', text: 'text-white' }, // Orange
  { from: 'from-[#a695e7]', to: 'to-[#8b76df]', bg: 'bg-[#a695e7]', text: 'text-white' }, // Violet
  { from: 'from-[#7bc862]', to: 'to-[#5fb244]', bg: 'bg-[#7bc862]', text: 'text-white' }, // Green
  { from: 'from-[#6ec9cb]', to: 'to-[#4cb6b9]', bg: 'bg-[#6ec9cb]', text: 'text-white' }, // Cyan
  { from: 'from-[#65aadd]', to: 'to-[#4493cf]', bg: 'bg-[#65aadd]', text: 'text-white' }, // Blue
  { from: 'from-[#ee7aae]', to: 'to-[#e55998]', bg: 'bg-[#ee7aae]', text: 'text-white' }, // Pink
];

export function getAvatarColors(name?: string) {
  if (!name) return TG_AVATAR_PALETTES[0];
  let hash = 0;
  for (let i = 0; i < name.length; i++) {
    hash = name.charCodeAt(i) + ((hash << 5) - hash);
  }
  const index = Math.abs(hash) % TG_AVATAR_PALETTES.length;
  return TG_AVATAR_PALETTES[index];
}

// Telegram username color mapping for group messages
export function getUsernameColor(name?: string): string {
  if (!name) return '#65aadd';
  const colors = ['#e17076', '#faa774', '#a695e7', '#7bc862', '#6ec9cb', '#65aadd', '#ee7aae'];
  let hash = 0;
  for (let i = 0; i < name.length; i++) {
    hash = name.charCodeAt(i) + ((hash << 5) - hash);
  }
  return colors[Math.abs(hash) % colors.length];
}

// Formats date for Telegram chat date dividers (e.g. "11 октября" or "Сегодня")
export function formatDateDivider(dateString: string): string {
  const date = new Date(dateString);
  if (isNaN(date.getTime())) return '';
  const now = new Date();
  
  if (
    date.getDate() === now.getDate() &&
    date.getMonth() === now.getMonth() &&
    date.getFullYear() === now.getFullYear()
  ) {
    return 'Сегодня';
  }

  const months = [
    'января', 'февраля', 'марта', 'апреля', 'мая', 'июня',
    'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'
  ];
  return `${date.getDate()} ${months[date.getMonth()]}${date.getFullYear() !== now.getFullYear() ? ` ${date.getFullYear()}` : ''}`;
}

// Shortens public key fingerprint for badge display
export function formatFingerprint(fingerprint?: string): string {
  if (!fingerprint) return 'UNVERIFIED';
  if (fingerprint.length <= 14) return fingerprint;
  return `${fingerprint.slice(0, 8)}...${fingerprint.slice(-5)}`;
}

// Truncates text with ellipsis
export function truncate(text: string, maxLength: number): string {
  if (text.length <= maxLength) return text;
  return `${text.slice(0, maxLength)}...`;
}
