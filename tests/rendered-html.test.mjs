import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("home presents the launcher and current NEXUS worlds", async () => {
  const source = await readFile("app/light-home.tsx", "utf8");
  assert.match(source, /GEARMORPH/);
  assert.match(source, /ARCHVALE/);
  assert.match(source, /PINEWOOD/);
  assert.match(source, /ELDERFALL/);
  assert.match(source, /IRONVEIL/);
  assert.match(source, /Что будем искать сегодня/);
  assert.match(source, /Скачать лаунчер/);
  assert.match(source, /Создать аккаунт/);
});

test("player skins are managed only from the profile", async () => {
  const [login, profile, api] = await Promise.all([
    readFile("app/login/page.tsx", "utf8"),
    readFile("app/profile/page.tsx", "utf8"),
    readFile("app/api/profile/skin/route.ts", "utf8"),
  ]);
  assert.doesNotMatch(login, /accept="image\/png"/);
  assert.match(login, /СКИН УСТАНАВЛИВАЕТСЯ ПОСЛЕ РЕГИСТРАЦИИ/);
  assert.match(profile, /Сменить скин/);
  assert.match(api, /validSkinPng\(bytes\)/);
  assert.match(await readFile('db/skinPng.ts','utf8'), /width!==64/);
  assert.match(api, /env\.SKINS\.put/);
});

test("registration uses email verification and has no Telegram flow", async () => {
  const [login, requestCode] = await Promise.all([
    readFile("app/login/page.tsx", "utf8"),
    readFile("app/api/auth/email/request-code/route.ts", "utf8"),
  ]);
  assert.doesNotMatch(login, /Telegram|telegram|TG \+ НИК/);
  assert.match(login, /verificationCode/);
  assert.match(login, /content-type.*application\/json/);
  assert.match(requestCode, /padStart\(6/);
  assert.match(requestCode, /600_000/);
});

test("password recovery uses an emailed one-time code", async () => {
  const [login, requestReset, confirmReset] = await Promise.all([
    readFile("app/login/page.tsx", "utf8"),
    readFile("app/api/auth/password-reset/request-code/route.ts", "utf8"),
    readFile("app/api/auth/password-reset/confirm/route.ts", "utf8"),
  ]);
  assert.match(login, /ЗАБЫЛИ ПАРОЛЬ/);
  assert.match(login, /СОХРАНИТЬ НОВЫЙ ПАРОЛЬ/);
  assert.match(requestReset, /password_reset_codes/);
  assert.match(requestReset, /verificationMailer/);
  assert.match(requestReset, /purpose:'reset'/);
  assert.match(await readFile('app/i18n/ru.json','utf8'), /восстановление аккаунта NEXUS/);
  assert.match(confirmReset, /hashPassword/);
  assert.match(confirmReset, /"sessions", "launcher_sessions", "game_login_tickets"/);
  assert.match(confirmReset, /DELETE FROM \$\{table\}/);
});

test("nickname cosmetics UI is entitlement driven", async () => {
  const profile = await readFile("app/profile/page.tsx", "utf8");
  assert.match(profile, /api\/profile\/cosmetics/);
  assert.doesNotMatch(profile, />ОБЫЧНЫЙ</);
  assert.match(profile, /entitlements\.nameStyles\.gradient/);
  assert.match(profile, /gradientStops\.filter/);
});

test("cosmetic backend rejects unowned and invalid gradients", async () => {
  const route = await readFile("app/api/profile/name-style/route.ts", "utf8");
  const model = await readFile("db/cosmetics.ts", "utf8");
  assert.match(route, /cosmeticReplay\(env.DB/);
  const replay = await readFile("db/cosmeticReplay.ts", "utf8");
  assert.match(replay, /COSMETIC_NOT_OWNED/);
  assert.match(route, /INVALID_GRADIENT/);
  assert.match(model, /stops\.length<2\|\|v\.stops\.length>5/);
});
