export const passwordFits = (value: string) => new TextEncoder().encode(value).length <= 72;
export const passwordTooLong = "Пароль превышает 72 байта. Сократите его.";
