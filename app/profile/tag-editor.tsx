"use client";
import {useCosmeticOperations} from './use-cosmetic-operations';
import {cosmeticOperationMessage} from './cosmetic-journal';
import {useI18n} from '../i18n/provider';


import { useEffect, useState } from "react";
import type { TagStyle } from "../../db/tagStyle";
import { ColorField, GradientEditor, GradientStopValue, SegmentedControl } from "./appearance-controls";

const defaults: TagStyle = { text: "Я тег!", mode: "COLOR", color: "#20D6FF", colors: ["#20D6FF", "#A855F7"], direction: "LEFT_TO_RIGHT" };

export function TagEditor({ nickname, onSaved, onDraftChange }: { nickname: string; onSaved: () => void; onDraftChange?: (style: TagStyle | null) => void }) {
 const {locale,t,message:messageText} = useI18n();

  const cosmeticSave=useCosmeticOperations();
  const [draft, setDraft] = useState<TagStyle>(defaults);
  const [allowed, setAllowed] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  useEffect(() => {
    let alive = true;
    fetch("/api/profile/tag", { cache: "no-store" }).then(async response => {
      if (!response.ok) throw Error("Не удалось загрузить редактор тега.");
      return response.json() as Promise<{ allowed: boolean; style: TagStyle | null }>;
    }).then(data => { if (alive) { setAllowed(data.allowed); if (data.style) setDraft(data.style); } })
      .catch(error => alive && setMessage(error.message)).finally(() => alive && setLoading(false));
    return () => { alive = false; };
  }, []);

  useEffect(() => { onDraftChange?.(allowed ? draft : null); }, [allowed, draft, onDraftChange]);

  async function save() {
    setBusy(true); setMessage("");
    try {
      const data = await cosmeticSave('tag',draft) as {style:TagStyle};
      setDraft(data.style); setMessage("Личный тег сохранён."); onSaved();
    } catch (error) { setMessage(cosmeticOperationMessage(error,locale==='en')); }
    finally { setBusy(false); }
  }

  if (loading) return <section className="studio-card"><p className="studio-muted">{t("Загрузка редактора личного тега…")}</p></section>;
  if (!allowed) return null;
  const gradient = draft.mode === "GRADIENT";
  const stops: GradientStopValue[] = draft.colors.map(color => ({ color, enabled: true }));
  const style = gradient ? { backgroundImage: `linear-gradient(${draft.direction === "RIGHT_TO_LEFT" ? "270deg" : "90deg"},${draft.colors.join(",")})` } : { color: draft.color };

  return <section className="studio-card studio-custom-tag">
    <header><div><h2>{t("Личный тег")}</h2><p>{t("Создайте собственную подпись перед игровым именем.")}</p></div></header>
    <label className="studio-field"><span>{t("Текст")}</span><input maxLength={24} value={draft.text} onChange={event => setDraft({ ...draft, text: event.target.value })} /></label>
    <div className="studio-counter"><span>{t("Скобки будут добавлены автоматически. До 24 символов.")}</span><b>{draft.text.length} / 24</b></div>
    <div className="studio-subsection"><span>{t("Стиль цвета")}</span><SegmentedControl label={t("Стиль личного тега")} value={draft.mode} options={[{ value: "COLOR", label: t("Один цвет") }, { value: "GRADIENT", label: t("Градиент") }]} onChange={mode => setDraft({ ...draft, mode })} /></div>
    {gradient ? <GradientEditor stops={stops} direction={draft.direction} onDirectionChange={direction => setDraft({ ...draft, direction })} onStopsChange={items => setDraft({ ...draft, colors: items.filter(item => item.enabled).map(item => item.color) })} /> : <ColorField label={t("Цвет тега")} value={draft.color} onChange={color => setDraft({ ...draft, color })} />}
    <div className="studio-inline-preview"><span className="studio-gradient-text" style={style}>[{draft.text || t("Тег")}]</span> <b>{nickname}</b></div>
    <div className="studio-section-actions"><span role="status" aria-live="polite">{messageText(message)}</span><button type="button" className="studio-button studio-button-primary" disabled={busy || !draft.text.trim()} onClick={save}>{busy ? t("Сохраняем…") : t("Сохранить тег")}</button></div>
  </section>;
}
