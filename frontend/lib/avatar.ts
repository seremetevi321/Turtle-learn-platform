const AVATAR_EMOJIS = [
  "🦊", "🦉", "🐨", "🐧", "🐰", "🦁", "🐼", "🦄",
  "🐢", "🦋", "🐬", "🦔", "🐿️", "🦖", "🐙", "🦜",
];

/** Стабильно выбирает эмодзи по id — один и тот же пользователь всегда получает один и тот же аватар */
export function avatarEmoji(seed: string): string {
  let hash = 0;
  for (let i = 0; i < seed.length; i++) {
    hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  }
  return AVATAR_EMOJIS[hash % AVATAR_EMOJIS.length];
}
