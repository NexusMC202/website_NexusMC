"use client";
import {LanguageToggle} from '../i18n/provider';
import {useI18n} from '../i18n/provider';


import {ThemeToggle} from '../platform/theme';
import Link from "next/link";
import { FormEvent, useEffect, useState } from "react";

type Mode = "login" | "register" | "reset";

export default function LoginPage() {
 const {t,message:messageText} = useI18n();

  const [mode, setMode] = useState<Mode>("register");
  const [challengeId, setChallengeId] = useState("");
  const [pendingForm, setPendingForm] = useState<FormData | null>(null);
  const [pendingEmail, setPendingEmail] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [draftEmail,setDraftEmail]=useState(''),[draftPassword,setDraftPassword]=useState(''),[cooldown,setCooldown]=useState(0);

  useEffect(() => {
    const timer=setTimeout(()=>{if (new URLSearchParams(window.location.search).get("mode") === "reset") setMode("reset")},0);return()=>clearTimeout(timer);
  }, []);

  useEffect(()=>{if(!challengeId||mode!=="register")return;const timer=setInterval(()=>setCooldown(v=>Math.max(0,v-1)),1000);document.getElementById("verificationCode")?.focus();return()=>clearInterval(timer)},[challengeId,mode]);

  async function resend(){setBusy(true);setError("");try{const r=await fetch("/api/auth/email/request-code",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({email:pendingEmail,password:draftPassword,deviceId:registrationDeviceId()})});const data=await r.json() as {error?:string;challengeId:string};if(!r.ok)throw Error(data.error||"Не удалось отправить код.");setChallengeId(data.challengeId);setCooldown(60);setNotice("Новый код отправлен. Предыдущий код больше не действует.")}catch(e){setError(e instanceof Error?e.message:"Ошибка соединения.")}finally{setBusy(false)}}

  function registrationDeviceId() {
    const key = "nexus_registration_device";
    let value = window.localStorage.getItem(key);
    if (!value) { value = crypto.randomUUID(); window.localStorage.setItem(key, value); }
    return value;
  }

  function switchMode(next: Mode) {
    setMode(next); setChallengeId(""); setPendingEmail(""); setError(""); setNotice("");
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setError("");
    const formData = new FormData(event.currentTarget);
    if (mode === "register" && !challengeId) {
      const email = String(formData.get("email") ?? "");
      try {
        const response = await fetch("/api/auth/email/request-code", {
          method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, password:String(formData.get("password")??""), deviceId: registrationDeviceId() }),
        });
        const result = await response.json() as { error?: string; challengeId?: string; email?: string };
        if (!response.ok || !result.challengeId) return setError(result.error ?? "Не удалось отправить код.");
        setCooldown(60); setPendingForm(formData); setChallengeId(result.challengeId); setPendingEmail(result.email ?? email);
      } catch {
        setError("Не удалось связаться с сервером. Проверьте интернет и попробуйте снова.");
      } finally {
        setBusy(false);
      }
      return;
    }
    if (mode === "reset" && !challengeId) {
      const email = String(formData.get("email") ?? "");
      try {
        const response = await fetch("/api/auth/password-reset/request-code", {
          method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email }),
        });
        const result = await response.json() as { error?: string; challengeId?: string; email?: string };
        if (!response.ok || !result.challengeId) return setError(result.error ?? "Не удалось отправить код.");
        setChallengeId(result.challengeId); setPendingEmail(result.email ?? email);
      } catch {
        setError("Не удалось связаться с сервером. Проверьте интернет и попробуйте снова.");
      } finally {
        setBusy(false);
      }
      return;
    }
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 20_000);
    try {
      const response = mode === "login"
        ? await fetch("/api/auth/login", {
            method: "POST", headers: { "content-type": "application/json" },
            body: JSON.stringify(Object.fromEntries(formData)), signal: controller.signal,
          })
        : mode === "register" ? await fetch("/api/auth/register", {
            method: "POST", signal: controller.signal, headers: { "content-type": "application/json" },
            body: JSON.stringify((() => {
              const registration = pendingForm ?? formData;
              return {
                ...Object.fromEntries(registration),
                challengeId,
                verificationCode: String(formData.get("verificationCode") ?? ""),
                deviceId: registrationDeviceId(),
              };
            })()),
          }) : await fetch("/api/auth/password-reset/confirm", {
            method: "POST", headers: { "content-type": "application/json" }, signal: controller.signal,
            body: JSON.stringify({
              email: pendingEmail, challengeId,
              verificationCode: String(formData.get("verificationCode") ?? ""),
              password: String(formData.get("password") ?? ""),
            }),
          });
      const result = await response.json().catch(() => ({})) as { error?: string };
      if (!response.ok) return setError(result.error ?? `Сервер не завершил запрос (${response.status}). Попробуйте ещё раз.`);
      if (mode === "reset") { switchMode("login"); setNotice("ПАРОЛЬ ИЗМЕНЁН. ТЕПЕРЬ ВОЙДИТЕ В АККАУНТ."); return; }
      window.location.href = mode === "register" ? "/profile/setup" : "/profile";
    } catch (requestError) {
      setError(requestError instanceof DOMException && requestError.name === "AbortError"
        ? "Сервер отвечает слишком долго. Попробуйте ещё раз."
        : "Соединение прервано. Проверьте интернет и повторите попытку.");
    } finally {
      window.clearTimeout(timeout);
      setBusy(false);
    }
  }

  return <main className="login-page path-login"><div className="nx-login-theme"><ThemeToggle/><LanguageToggle/></div>
    <Link className="back-link" href="/">← <span>{t("ВЕРНУТЬСЯ В NEXUS")}</span></Link>
    <section className="identity-choice">
      <p>{t("IDENTITY GATE / PLAYER ACCESS")}</p>
      <h1>{mode === "register" ? <>{t("НАЧАТЬ")}<br />{t("ПУТЬ")}</> : mode === "reset" ? <>{t("ВЕРНУТЬ")}<br />{t("ДОСТУП")}</> : <>{t("СНОВА")}<br />{t("В NEXUS")}</>}</h1>
      <div className="choice-tabs choice-tabs-email">
        <button className={mode === "register" ? "active" : ""} disabled={busy} onClick={() => switchMode("register")}>
          <b>{t("Новый игрок")}</b><span>{t("Создайте единый аккаунт NEXUS и подтвердите почту шестизначным кодом.")}</span>
        </button>
        <button className={mode === "login" ? "active" : ""} disabled={busy} onClick={() => switchMode("login")}>
          <b>{t("Уже есть аккаунт")}</b><span>{t("Войдите по Minecraft-нику или электронной почте.")}</span>
        </button>
      </div>
    </section>

    <form className="login-panel" onSubmit={submit}>
      {mode==="register"&&<><ol className="nx-registration-steps" aria-label={t("Этапы регистрации")}><li aria-current={!challengeId?"step":undefined}>{t("1. Аккаунт")}</li><li aria-current={challengeId?"step":undefined}>{t("2. Почта")}</li><li>{t("3. Игровой профиль")}</li></ol><p className="nx-registration-step-note">{challengeId?t("Подтверди почту. Затем выберешь ник Minecraft."):t("Сначала почта и пароль. Ник Minecraft выберешь после подтверждения.")}</p></>}
      <div className="form-mode form-mode-email">
        <button type="button" className={mode === "register" ? "active" : ""} disabled={busy} onClick={() => switchMode("register")}>{t("РЕГИСТРАЦИЯ")}</button>
        <button type="button" className={mode === "login" ? "active" : ""} disabled={busy} onClick={() => switchMode("login")}>{t("ВХОД")}</button>
      </div>
      {mode === "login" && <>
        <label htmlFor="identifier">{t("НИК ИЛИ ЭЛЕКТРОННАЯ ПОЧТА")}</label>
        <input id="identifier" name="identifier" required autoComplete="username" placeholder={t("Steve или you@example.com")} />
        <label htmlFor="password">{t("ПАРОЛЬ")}</label>
        <input id="password" name="password" type="password" required minLength={8} autoComplete="current-password" />
        <button type="button" className="forgot-password" disabled={busy} onClick={() => switchMode("reset")}>{t("ЗАБЫЛИ ПАРОЛЬ?")}</button>
      </>}
      {mode === "register" && !challengeId && <>
        <label htmlFor="email">{t("ЭЛЕКТРОННАЯ ПОЧТА")}</label>
        <input id="email" name="email" type="email" value={draftEmail} onChange={e=>setDraftEmail(e.target.value)} required autoComplete="email" placeholder="you@example.com" />
        <label htmlFor="registerPassword">{t("ПАРОЛЬ")}</label>
        <input id="registerPassword" name="password" type="password" value={draftPassword} onChange={e=>setDraftPassword(e.target.value)} required minLength={8} maxLength={1024} autoComplete="new-password" placeholder={t("Минимум 8 символов")} />
        <p className="registration-skin-note">{t("СКИН УСТАНАВЛИВАЕТСЯ ПОСЛЕ РЕГИСТРАЦИИ В ЛИЧНОМ ПРОФИЛЕ")}</p>
      </>}
      {mode === "register" && challengeId && <div className="email-code-step">
        <span className="email-code-success">{t("✓ КОД ОТПРАВЛЕН")}</span><h2>{pendingEmail}</h2>
        <p>{t("Введите шесть цифр из письма. Код действует 10 минут.")}</p>
        <label htmlFor="verificationCode">{t("КОД ПОДТВЕРЖДЕНИЯ")}</label>
        <input id="verificationCode" name="verificationCode" className="verification-code" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} required placeholder="000000" />
        <button type="button" className="change-email" disabled={busy||cooldown>0} onClick={resend}>{cooldown>0?t("Повторная отправка через {seconds} с",{seconds:cooldown}):t("Отправить код ещё раз")}</button>
        <button type="button" className="change-email" disabled={busy} onClick={() => { setChallengeId(""); setPendingForm(null); }}>{t("ИЗМЕНИТЬ ПОЧТУ")}</button>
      </div>}
      {mode === "reset" && !challengeId && <>
        <div className="reset-heading"><span>{t("ВОССТАНОВЛЕНИЕ АККАУНТА")}</span><p>{t("Укажите почту, привязанную к аккаунту NEXUS. Мы отправим код подтверждения.")}</p></div>
        <label htmlFor="resetEmail">{t("ЭЛЕКТРОННАЯ ПОЧТА")}</label>
        <input id="resetEmail" name="email" type="email" required autoComplete="email" placeholder="you@example.com" />
        <button type="button" className="change-email" disabled={busy} onClick={() => switchMode("login")}>{t("← ВЕРНУТЬСЯ КО ВХОДУ")}</button>
      </>}
      {mode === "reset" && challengeId && <div className="email-code-step">
        <span className="email-code-success">{t("✓ КОД ОТПРАВЛЕН")}</span><h2>{pendingEmail}</h2>
        <p>{t("Введите код из письма и придумайте новый пароль.")}</p>
        <label htmlFor="resetCode">{t("КОД ПОДТВЕРЖДЕНИЯ")}</label>
        <input id="resetCode" name="verificationCode" className="verification-code" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} required placeholder="000000" />
        <label htmlFor="newPassword">{t("НОВЫЙ ПАРОЛЬ")}</label>
        <input id="newPassword" name="password" type="password" minLength={8} required autoComplete="new-password" placeholder={t("Минимум 8 символов")} />
        <button type="button" className="change-email" disabled={busy} onClick={() => { setChallengeId(""); setPendingEmail(""); }}>{t("ЗАПРОСИТЬ КОД ЗАНОВО")}</button>
      </div>}
      {error && <p className="form-error" role="alert">{messageText(error)}</p>}
      {notice && <p className="form-notice" role="status">{messageText(notice)}</p>}
      <button className="auth-submit" disabled={busy}>
        {busy ? t("ПОДОЖДИТЕ…") : mode === "login" ? t("ВОЙТИ В NEXUS →") : mode === "reset" ? challengeId ? t("СОХРАНИТЬ НОВЫЙ ПАРОЛЬ →") : t("ПОЛУЧИТЬ КОД →") : challengeId ? t("ПОДТВЕРДИТЬ И СОЗДАТЬ →") : t("ПОЛУЧИТЬ 6-ЗНАЧНЫЙ КОД →")}
      </button>
      <p className="session-note">{t("Код отправляется только на указанную электронную почту. Никому не сообщайте его.")}</p>
    </form>
  </main>;
}
