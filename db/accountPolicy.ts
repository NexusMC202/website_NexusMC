/** Shared server-authoritative credentials and game identity rules. */
export const reservedUsernames = new Set(["admin", "administrator", "owner", "system", "nexus", "support", "moderator", "root"]);
export function accountFields(email: string, nick: string, password: string, displayName?: string) {
  const normalizedEmail = email.trim().toLowerCase();
  const username = nick.trim().toLowerCase();
  const display = (displayName ?? nick).trim();
  if (normalizedEmail.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) throw new Error("Введите корректную почту.");
  if (!/^[a-z0-9_]{3,16}$/.test(username) || reservedUsernames.has(username)) throw new Error("Выберите другой ник: 3–16 латинских букв, цифр или _.");
  if (password.length < 8 || password.length > 1024 || !password.trim()) throw new Error("Пароль: от 8 до 1024 символов.");
  if (!display || display.length > 64 || /[\u0000-\u001f\u007f]/.test(display)) throw new Error("Имя профиля: от 1 до 64 символов.");
  return { email: normalizedEmail, username, displayName: display };
}

export function accountCredentials(email:string,password:string){
 const normalizedEmail=email.trim().toLowerCase();
 if(normalizedEmail.length>254||! /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail))throw new Error("Введите корректную почту.");
 if(password.length<8||password.length>1024||!password.trim())throw new Error("Пароль: от 8 до 1024 символов.");
 return {email:normalizedEmail};
}

/** Registration accepts strings only; never coerce objects/files into credentials. */
export function registrationPayload(value: unknown): Record<string, string> {
 if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Некорректные поля запроса.');
 const fields: Record<string, string> = {};
 const entries = value instanceof FormData ? [...value.entries()] : Object.entries(value);
 for (const [key, field] of entries) {
  if (typeof field !== 'string' || field.length > 1024 || Object.hasOwn(fields, key)) throw new Error('Некорректные поля запроса.');
  Object.defineProperty(fields, key, {value:field,enumerable:true});
 }
 return fields;
}
