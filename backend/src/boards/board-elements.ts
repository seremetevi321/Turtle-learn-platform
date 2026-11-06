/**
 * Элементы доски приходят от браузера, то есть им нельзя доверять: сервер
 * хранит их как есть и раздаёт другим участникам. Здесь — минимальная
 * проверка формы и вырезание того, что может навредить у получателя.
 */

export interface BoardElement {
  id: string;
  type: string;
  version: number;
  versionNonce: number;
  isDeleted?: boolean;
  link?: string | null;
  [key: string]: unknown;
}

/** Встраиваемые страницы (iframe) на доске не нужны и небезопасны */
const FORBIDDEN_TYPES = new Set(['embeddable', 'iframe']);

/** Сколько элементов принимаем за одно обновление и сколько храним всего */
export const MAX_ELEMENTS_PER_UPDATE = 1000;
export const MAX_ELEMENTS_PER_BOARD = 20000;

export function sanitizeElement(raw: unknown): BoardElement | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const el = raw as Record<string, unknown>;
  if (
    typeof el.id !== 'string' ||
    el.id.length === 0 ||
    el.id.length > 64 ||
    typeof el.type !== 'string' ||
    el.type.length > 32 ||
    FORBIDDEN_TYPES.has(el.type) ||
    typeof el.version !== 'number' ||
    !Number.isFinite(el.version) ||
    typeof el.versionNonce !== 'number'
  ) {
    return null;
  }
  // Ссылка на элементе открывается по клику у собеседника: javascript:
  // и прочие схемы кроме http(s) выбрасываем
  if (el.link !== undefined && el.link !== null) {
    if (typeof el.link !== 'string' || !/^https?:\/\//i.test(el.link)) {
      el.link = null;
    }
  }
  return el as BoardElement;
}

/**
 * Какая версия элемента новее — то же правило, что у Excalidraw при
 * слиянии правок: больше version; при равной — меньше versionNonce.
 * Так сервер и браузеры приходят к одному и тому же результату.
 */
export function isNewer(incoming: BoardElement, existing?: BoardElement) {
  if (!existing) return true;
  if (incoming.version !== existing.version) {
    return incoming.version > existing.version;
  }
  return incoming.versionNonce < existing.versionNonce;
}
