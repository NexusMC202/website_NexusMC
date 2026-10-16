"use client";
import {useCosmeticOperations} from './use-cosmetic-operations';
import {cosmeticOperationMessage} from './cosmetic-journal';
import {useI18n} from '../i18n/provider';


import Link from "next/link";
import {
  ChangeEvent,
  CSSProperties,
  useCallback,
  useEffect,
  useMemo,
  useState,
} from "react";
import type { TagStyle } from "../../db/tagStyle";

import { CosmeticCards } from "../subscription-cards";
import {
  ColorField,
  GradientDirection,
  GradientEditor,
  GradientStopValue,
  SegmentedControl,
} from "./appearance-controls";
import { SkinViewer3D } from "./skin-viewer";
import { TagEditor } from "./tag-editor";

type SkinModel = "default" | "slim";
type NameStyleMode = "NONE" | "COLOR" | "GRADIENT" | "RAINBOW";
type NameGlyph = "DEFAULT" | "PRIME_CIRCUIT" | "PRIME_ARCANE";
type Profile = {
  email: string;
  minecraftNick: string;
  skinUrl?: string | null;
  skinModel: SkinModel;
  activeNameColor: string;
  nameStyleMode: NameStyleMode;
  nameStyleSecondary: string;
  nameGlyph: NameGlyph;
  canChangeNickname?: boolean;
};
type Activity = {
  kind: string;
  detail: string;
  source: string;
  createdAt: number;
};
type Donation = {
  title: string;
  amountMinor: number;
  currency: string;
  status: string;
  createdAt: number;
};
type Tag = {
  id: string;
  display_text: string;
  prefix: string;
  suffix: string;
  color: string;
};
type Cosmetics = {
  entitlements: {
    nameStyles: { color: boolean; gradient: boolean; rainbow: boolean };
    glyph: boolean;
    tags: Tag[];
  };
  current: {
    mode: NameStyleMode;
    color: string;
    gradient: {
      stops: { color: string; position: number }[];
      smooth: boolean;
      direction: string;
    } | null;
    rainbow: {
      speed: number;
      saturation: number;
      brightness: number;
      direction: string;
    } | null;
    activeTag: string | null;
  };
};


const initialStops: GradientStopValue[] = [
  { color: "#FFD17A", enabled: true },
  { color: "#F27A3D", enabled: false },
  { color: "#E8321C", enabled: true },
  { color: "#8B5CF6", enabled: false },
  { color: "#20D6FF", enabled: false },
];
const NEXUS_SERVERS = [
  {
    id: "main",
    name: "GearMorph",
    platform: "NeoForge 1.21.1",
    state: "АКТИВЕН",
  },
  {
    id: "building",
    name: "Archvale",
    platform: "Fabric 1.21.1",
    state: "ГОТОВИТСЯ",
  },
  {
    id: "pinewood",
    name: "Pinewood",
    platform: "Vanilla+ 1.21.11",
    state: "ГОТОВИТСЯ",
  },
  { id: "elderfall", name: "Elderfall", platform: "RPG", state: "ЗАКРЫТ" },
];

function textStyle(
  mode: NameStyleMode,
  color: string,
  gradient: string,
): CSSProperties | undefined {
  if (mode === "COLOR") return { color };
  if (mode === "GRADIENT") return { backgroundImage: gradient };
  return undefined;
}

function glyphNick(glyph: NameGlyph, nick: string) {
  if (glyph === "PRIME_CIRCUIT") return `◇ ${nick} ◇`;
  if (glyph === "PRIME_ARCANE") return `✦ ${nick} ✦`;
  return nick;
}

export default function ProfilePage() {
 const {locale,t} = useI18n();
 const dateTime = new Intl.DateTimeFormat(locale,{dateStyle:"medium",timeStyle:"short"});

  const [profile, setProfile] = useState<Profile | null>(null);
  const [cosmetics, setCosmetics] = useState<Cosmetics | null>(null);
  const [activity, setActivity] = useState<Activity[]>([]);
  const [donations, setDonations] = useState<Donation[]>([]);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState("");
  const [saving, setSaving] = useState(false);
  const [nameColor, setNameColor] = useState("#FFFFFF");
  const [nameStyleMode, setNameStyleMode] = useState<NameStyleMode>("NONE");
  const [nameGlyph, setNameGlyph] = useState<NameGlyph>("DEFAULT");
  const [gradientStops, setGradientStops] = useState(initialStops);
  const [direction, setDirection] =
    useState<GradientDirection>("LEFT_TO_RIGHT");
  const [rainbow, setRainbow] = useState({
    speed: 1,
    saturation: 0.78,
    brightness: 1,
    direction: "LEFT_TO_RIGHT",
  });
  const [selectedTag, setSelectedTag] = useState<string | null>(null);
  const [customTagDraft, setCustomTagDraft] = useState<TagStyle | null>(null);
  const [nicknameDraft, setNicknameDraft] = useState("");
  const [savedSignature, setSavedSignature] = useState("");

  const appearanceSignature = useMemo(
    () =>
      JSON.stringify({
        nameColor,
        nameStyleMode,
        nameGlyph,
        gradientStops,
        direction,
        rainbow,
        selectedTag,
      }),
    [
      nameColor,
      nameStyleMode,
      nameGlyph,
      gradientStops,
      direction,
      rainbow,
      selectedTag,
    ],
  );
  const dirty = Boolean(
    savedSignature && appearanceSignature !== savedSignature,
  );
  const activeStops = gradientStops.filter((stop) => stop.enabled);
  const gradientCss = `linear-gradient(${direction === "RIGHT_TO_LEFT" ? "270deg" : "90deg"},${activeStops.map((stop) => stop.color).join(",")})`;

  const refreshOverview = useCallback(async () => {
    const response = await fetch("/api/profile/overview", {
      cache: "no-store",
    });
    if (!response.ok) return;
    const result = (await response.json()) as {
      activity: Activity[];
      donations: Donation[];
    };
    setActivity(result.activity);
    setDonations(result.donations);
  }, []);

  const refreshCosmetics = useCallback(
    async (glyphOverride: NameGlyph = "DEFAULT") => {
      const response = await fetch("/api/profile/cosmetics", {
        cache: "no-store",
      });
      if (!response.ok) return;
      const data = (await response.json()) as Cosmetics;
      let loadedStops = initialStops;
      let loadedDirection: GradientDirection = "LEFT_TO_RIGHT";
      const loadedRainbow = data.current.rainbow ?? {
        speed: 1,
        saturation: 0.78,
        brightness: 1,
        direction: "LEFT_TO_RIGHT",
      };
      setCosmetics(data);
      setNameStyleMode(data.current.mode);
      setNameColor(data.current.color);
      setSelectedTag(data.current.activeTag);
      if (data.current.gradient) {
        loadedDirection = data.current.gradient.direction as GradientDirection;
        loadedStops = initialStops.map((stop, index) =>
          data.current.gradient?.stops[index]
            ? { color: data.current.gradient.stops[index].color, enabled: true }
            : { ...stop, enabled: false },
        );
      }
      setDirection(loadedDirection);
      setGradientStops(loadedStops);
      setRainbow(loadedRainbow);
      setSavedSignature(
        JSON.stringify({
          nameColor: data.current.color,
          nameStyleMode: data.current.mode,
          nameGlyph: glyphOverride,
          gradientStops: loadedStops,
          direction: loadedDirection,
          rainbow: loadedRainbow,
          selectedTag: data.current.activeTag,
        }),
      );
    },
    [],
  );

  useEffect(() => {
    fetch("/api/auth/session", { cache: "no-store" })
      .then(async (response) => {
        if (!response.ok) {
          window.location.href = "/login";
          return null;
        }
        return response.json() as Promise<{
          authenticated: boolean;
          user: Profile;
        }>;
      })
      .then(async (result) => {
        if (!result?.authenticated) return;
        if(!result.user.minecraftNick){window.location.href="/profile/setup";return;}
        const user = {
          ...result.user,
          skinModel: result.user.skinModel ?? "default",
          activeNameColor: result.user.activeNameColor ?? "#FFFFFF",
          nameStyleMode: result.user.nameStyleMode ?? "NONE",
          nameStyleSecondary: result.user.nameStyleSecondary ?? "#7C3CFF",
          nameGlyph: result.user.nameGlyph ?? "DEFAULT",
        };
        setProfile(user);
        setNicknameDraft(user.minecraftNick);
        setNameGlyph(user.nameGlyph);
        await Promise.all([
          refreshCosmetics(user.nameGlyph),
          refreshOverview(),
        ]);
      })
      .finally(() => setLoading(false));
  }, [refreshCosmetics, refreshOverview]);

  async function uploadSkin(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;
    setNotice("Загружаем скин…");
    const data = new FormData();
    data.set("skin", file);
    const response = await fetch("/api/profile/skin", {
      method: "PUT",
      body: data,
    });
    const result = (await response.json()) as {
      error?: string;
      skinUrl?: string;
    };
    if (!response.ok)
      return setNotice(result.error ?? "Не удалось загрузить скин.");
    setProfile((current) =>
      current ? { ...current, skinUrl: result.skinUrl } : current,
    );
    setNotice("Скин обновлён.");
    void refreshOverview();
  }

  async function setSkinModel(model: SkinModel) {
    if (!profile || model === profile.skinModel) return;
    const response = await fetch("/api/profile/skin", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ model }),
    });
    const result = (await response.json()) as { error?: string };
    if (!response.ok)
      return setNotice(result.error ?? "Не удалось сохранить модель.");
    setProfile({ ...profile, skinModel: model });
    setNotice("Модель скина сохранена.");
  }

  async function saveNickname() {
    if (
      !profile?.canChangeNickname ||
      !window.confirm(
        t("Смена ника изменяет UUID. Инвентарь и прогресс автоматически НЕ переносятся. Вы вышли из игры и хотите продолжить?"),
      )
    )
      return;
    const response = await fetch("/api/profile/nickname", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ minecraftNick: nicknameDraft }),
    });
    const result = (await response.json()) as {
      error?: string;
      minecraftNick?: string;
    };
    if (!response.ok)
      return setNotice(result.error ?? "Не удалось изменить ник.");
    const minecraftNick = result.minecraftNick ?? nicknameDraft;
    setProfile({ ...profile, minecraftNick });
    setNicknameDraft(minecraftNick);
    setNotice("Ник сохранён. Перезайдите в лаунчер и игру.");
  }

  const cosmeticSave=useCosmeticOperations();

  async function saveAppearance() {
    setSaving(true);
    setNotice("");
    try {
      await cosmeticSave('name-style',{
        mode:nameStyleMode,primary:nameColor,secondary:activeStops[1]?.color??nameColor,glyph:nameGlyph,
        gradient:{stops:activeStops.map((stop,index)=>({color:stop.color,position:index/Math.max(1,activeStops.length-1)})),smooth:true,direction},rainbow,
      });
      await cosmeticSave('active-tag',{activeTag:selectedTag});
      setSavedSignature(appearanceSignature);
      setNotice("Оформление профиля сохранено.");
      await refreshCosmetics(nameGlyph);
    } catch (error) {
      setNotice(cosmeticOperationMessage(error,locale==='en'));
    } finally {
      setSaving(false);
    }
  }

  function resetAppearance() {
    if (!profile) return;
    setNameGlyph(profile.nameGlyph);
    void refreshCosmetics(profile.nameGlyph);
  }

  const selectedTagData = cosmetics?.entitlements.tags.find(
    (tag) => tag.id === selectedTag,
  );
  const customActive = Boolean(selectedTag?.startsWith("custom:"));
  const tagText =
    customActive && customTagDraft
      ? customTagDraft.text
      : selectedTagData?.display_text;
  const tagStyle: CSSProperties | undefined =
    customActive && customTagDraft
      ? customTagDraft.mode === "GRADIENT"
        ? {
            backgroundImage: `linear-gradient(${customTagDraft.direction === "RIGHT_TO_LEFT" ? "270deg" : "90deg"},${customTagDraft.colors.join(",")})`,
          }
        : { color: customTagDraft.color }
      : selectedTagData
        ? { color: selectedTagData.color }
        : undefined;
  const nick = glyphNick(nameGlyph, profile?.minecraftNick ?? "");
  const nameClass = `studio-gradient-text ${nameStyleMode.toLowerCase()} ${nameStyleMode === "RAINBOW" ? "is-rainbow" : ""}`;
  const tagClass = `studio-gradient-text ${customActive && customTagDraft?.mode === "GRADIENT" ? "gradient" : ""}`;

  return (
    <main className="profile-page profile-studio-page" id="nx-content">

      <section className="profile-studio-shell">
        <header className="studio-page-heading">
          <div>
            <span>{t("Профиль игрока")}</span>
            <h1>{t("Студия оформления")}</h1>
            <p>
               {t("Настройте внешний вид своего профиля и сразу оцените результат.")} </p>
          </div>
          <Link href="/profile/customize">{t("Фоны и рамки →")}</Link>
        </header>
        {loading && <div className="profile-loading">{t("Загрузка профиля…")}</div>}
        {profile && (
          <>
            <section className="nx-profile-identity" aria-label={t("Профиль NEXUS")}>
              <div><span className="nx-profile-monogram" aria-hidden="true">{profile.minecraftNick.slice(0,1).toUpperCase()}</span><div><span className="nx-eyebrow">{t("NEXUS IDENTITY")}</span><h2>{profile.minecraftNick}</h2><p>{t("Игровой облик, миры и история аккаунта.")}</p></div></div>
              <nav aria-label={t("Разделы профиля")}><a href="#profile-games">{t("Миры")}</a><Link href="/projects">{t("Проекты ↗")}</Link><a href="#profile-activity">{t("Активность")}</a><Link href="/profile/customize">{t("Оформление")}</Link><span title={t("Социальные функции пока не подключены")}>{t("Друзья · скоро")}</span><span title={t("Достижения пока не подключены")}>{t("Достижения · скоро")}</span></nav>
            </section>
            <div className="profile-studio-layout">
              <aside className="studio-preview-column">
                <section className="studio-preview-card">
                  <header>
                    <span>{t("Live preview")}</span>
                    <i>{t("● В реальном времени")}</i>
                  </header>
                  <div className="studio-skin-stage">
                    {profile.skinUrl ? (
                      <SkinViewer3D
                        skinUrl={profile.skinUrl}
                        model={profile.skinModel}
                        nick={profile.minecraftNick}
                      />
                    ) : (
                      <div className="skin-placeholder">
                        {profile.minecraftNick[0]}
                      </div>
                    )}
                  </div>
                  <div className="studio-identity-preview">
                    {tagText && (
                      <span className={tagClass} style={tagStyle}>
                        [{tagText}]
                      </span>
                    )}{" "}
                    <strong
                      className={nameClass}
                      style={textStyle(nameStyleMode, nameColor, gradientCss)}
                    >
                      {nick}
                    </strong>
                    <small>{t("Игрок NEXUS")}</small>
                  </div>
                  <p className="studio-model-hint">
                     {t("Перетаскивайте модель для вращения · колёсико меняет масштаб")} </p>
                  <SegmentedControl
                    label={t("Модель рук")}
                    value={profile.skinModel}
                    options={[
                      { value: "default", label: "Classic · 4 px" },
                      { value: "slim", label: "Slim · 3 px" },
                    ]}
                    onChange={setSkinModel}
                  />
                  <label
                    className="studio-button studio-button-secondary"
                    htmlFor="profileSkin"
                  >
                     {t("Сменить скин")} </label>
                  <input
                    className="studio-file-input"
                    id="profileSkin"
                    type="file"
                    accept="image/png"
                    onChange={uploadSkin}
                  />
                </section>
              </aside>
              <div className="studio-editor-column">
                {profile.canChangeNickname && (
                  <section className="studio-card studio-nickname-change">
                    <header>
                      <div>
                        <h2>{t("Игровой ник")}</h2>
                        <p>
                           {t("Смена ника изменяет UUID. Инвентарь и прогресс автоматически НЕ переносятся.")} </p>
                      </div>
                    </header>
                    <div>
                      <label className="studio-field">
                        <span>{t("Ник Minecraft")}</span>
                        <input
                          value={nicknameDraft}
                          maxLength={16}
                          onChange={(event) =>
                            setNicknameDraft(event.target.value)
                          }
                        />
                      </label>
                      <button
                        className="studio-button studio-button-secondary"
                        disabled={
                          !/^[A-Za-z0-9_]{3,16}$/.test(nicknameDraft) ||
                          nicknameDraft === profile.minecraftNick
                        }
                        onClick={saveNickname}
                      >
                         {t("Изменить ник")} </button>
                    </div>
                  </section>
                )}
                {cosmetics && (
                  <section className="studio-card">
                    <header>
                      <div>
                        <h2>{t("Оформление ника")}</h2>
                        <p>{t("Настройте цвет и стиль игрового имени.")}</p>
                      </div>
                    </header>
                    <div
                      className={`studio-name-preview ${nameClass}`}
                      style={textStyle(nameStyleMode, nameColor, gradientCss)}
                    >
                      {nick}
                    </div>
                    <div className="studio-subsection">
                      <span>{t("Режим цвета")}</span>
                      <SegmentedControl
                        label={t("Режим цвета ника")}
                        value={nameStyleMode}
                        options={
                          [
                            cosmetics.entitlements.nameStyles.color && {
                              value: "COLOR" as const,
                              label: t("Один цвет"),
                            },
                            cosmetics.entitlements.nameStyles.gradient && {
                              value: "GRADIENT" as const,
                              label: t("Градиент"),
                            },
                            cosmetics.entitlements.nameStyles.rainbow && {
                              value: "RAINBOW" as const,
                              label: "Rainbow",
                            },
                          ].filter(Boolean) as {
                            value: NameStyleMode;
                            label: string;
                          }[]
                        }
                        onChange={setNameStyleMode}
                      />
                    </div>
                    {nameStyleMode === "COLOR" && (
                      <ColorField
                        label={t("Цвет ника")}
                        value={nameColor}
                        onChange={setNameColor}
                      />
                    )}
                    {nameStyleMode === "GRADIENT" && (
                      <GradientEditor
                        stops={gradientStops}
                        direction={direction}
                        onStopsChange={setGradientStops}
                        onDirectionChange={setDirection}
                      />
                    )}
                    {nameStyleMode === "RAINBOW" && (
                      <div className="studio-rainbow-controls">
                        <label>
                          <span>{t("Скорость")}</span>
                          <input
                            type="range"
                            min="0.1"
                            max="5"
                            step="0.1"
                            value={rainbow.speed}
                            onChange={(event) =>
                              setRainbow({
                                ...rainbow,
                                speed: Number(event.target.value),
                              })
                            }
                          />
                        </label>
                        <label>
                          <span>{t("Насыщенность")}</span>
                          <input
                            type="range"
                            min="0.2"
                            max="1"
                            step="0.05"
                            value={rainbow.saturation}
                            onChange={(event) =>
                              setRainbow({
                                ...rainbow,
                                saturation: Number(event.target.value),
                              })
                            }
                          />
                        </label>
                        <label>
                          <span>{t("Яркость")}</span>
                          <input
                            type="range"
                            min="0.2"
                            max="1"
                            step="0.05"
                            value={rainbow.brightness}
                            onChange={(event) =>
                              setRainbow({
                                ...rainbow,
                                brightness: Number(event.target.value),
                              })
                            }
                          />
                        </label>
                      </div>
                    )}
                    {cosmetics.entitlements.glyph && (
                      <div className="studio-subsection">
                        <span>{t("Glyph")}</span>
                        <div className="studio-glyph-grid">
                          {(
                            [
                              "DEFAULT",
                              "PRIME_CIRCUIT",
                              "PRIME_ARCANE",
                            ] as NameGlyph[]
                          ).map((glyph) => (
                            <button
                              type="button"
                              key={glyph}
                              className={nameGlyph === glyph ? "is-active" : ""}
                              aria-pressed={nameGlyph === glyph}
                              onClick={() => setNameGlyph(glyph)}
                            >
                              <b>
                                {glyph === "DEFAULT"
                                  ? "Aa"
                                  : glyph === "PRIME_CIRCUIT"
                                    ? "◇ Aa ◇"
                                    : "✦ Aa ✦"}
                              </b>
                              <span>
                                {glyph === "DEFAULT"
                                  ? t("Без знака")
                                  : glyph === "PRIME_CIRCUIT"
                                    ? "Circuit"
                                    : "Arcane"}
                              </span>
                              {nameGlyph === glyph && <i>✓</i>}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                  </section>
                )}
                {cosmetics && (
                  <section className="studio-card">
                    <header>
                      <div>
                        <h2>{t("Тег профиля")}</h2>
                        <p>{t("Тег отображается перед игровым именем.")}</p>
                      </div>
                      {tagText && (
                        <span className="studio-active-tag">
                           {t("Активен: [")}{tagText}]
                        </span>
                      )}
                    </header>
                    <div className="studio-tag-grid">
                      <button
                        type="button"
                        className={!selectedTag ? "is-active" : ""}
                        onClick={() => setSelectedTag(null)}
                      >
                        <b>{t("Без тега")}</b>
                        {!selectedTag && <i>✓</i>}
                      </button>
                      {cosmetics.entitlements.tags.map((tag) => (
                        <button
                          type="button"
                          key={tag.id}
                          className={selectedTag === tag.id ? "is-active" : ""}
                          style={{ "--tag-color": tag.color } as CSSProperties}
                          onClick={() => setSelectedTag(tag.id)}
                        >
                          <b>
                            {tag.prefix}
                            {tag.display_text}
                            {tag.suffix}
                          </b>
                          {selectedTag === tag.id && <i>✓</i>}
                        </button>
                      ))}
                    </div>
                  </section>
                )}
                <TagEditor
                  nickname={profile.minecraftNick}
                  onDraftChange={setCustomTagDraft}
                  onSaved={() => void refreshCosmetics(nameGlyph)}
                />
                <div className="studio-save-bar">
                  <div>
                    <i className={dirty ? "is-dirty" : ""} />
                    {notice ||
                      (dirty
                        ? t("Есть несохранённые изменения")
                        : t("Все изменения сохранены"))}
                  </div>
                  <button
                    className="studio-button studio-button-ghost"
                    disabled={!dirty || saving}
                    onClick={resetAppearance}
                  >
                     {t("Сбросить")} </button>
                  <button
                    className="studio-button studio-button-primary"
                    disabled={
                      !dirty ||
                      saving ||
                      !/^#[0-9A-F]{6}$/.test(nameColor) ||
                      activeStops.length < 2
                    }
                    onClick={saveAppearance}
                  >
                    {saving ? t("Сохраняем…") : t("Сохранить изменения")}
                  </button>
                </div>
              </div>
            </div>
            <section id="profile-games" className="profile-ledger studio-account-section">
              <header>
                <p>{t("Серверы")}</p>
                <h2>{t("Данные серверов")}</h2>
              </header>
              <p className="store-message">
                 {t("Ник, тег, дизайн ника, игровое время и покупки учитываются отдельно для каждого сервера.")} </p>
              <div className="server-profile-grid">
                {NEXUS_SERVERS.map((server) => (
                  <article
                    className={server.state === "АКТИВЕН" ? "" : "is-future"}
                    key={server.id}
                  >
                    <header>
                      <div>
                        <b>{server.name}</b>
                        <small>{server.platform}</small>
                      </div>
                      <span>{t(server.state)}</span>
                    </header>
                    <div className="server-stat-grid">
                      <div>
                        <small>{t("НИК НА СЕРВЕРЕ")}</small>
                        <strong>
                          {server.id === "main"
                            ? profile.minecraftNick
                            : t("Не настроен")}
                        </strong>
                      </div>
                      <div>
                        <small>{t("НАГРАНО")}</small>
                        <strong>
                          {server.id === "main" ? t("Синхронизация") : t("0 мин")}
                        </strong>
                      </div>
                      <div>
                        <small>{t("ТЕГ И ДИЗАЙН")}</small>
                        <strong>{t("Покупаются отдельно")}</strong>
                      </div>
                      <div>
                        <small>{t("ПОКУПКИ")}</small>
                        <strong>
                          {server.state === "АКТИВЕН"
                            ? t("Доступны")
                            : t("После открытия")}
                        </strong>
                      </div>
                    </div>
                  </article>
                ))}
              </div>
            </section>
            <section className="profile-ledger studio-account-section">
              <header>
                <p>{t("Разовые покупки")}</p>
                <h2>{t("Магазин")}</h2>
              </header>
              <p className="store-message">
                 {t("Дизайн ника и личный тег приобретаются отдельно. Каждая покупка даёт одно сохранение настроек. Игровые предметы после оплаты появятся в истории покупок для выдачи на выбранном сервере.")} </p>
              <CosmeticCards />
            </section>
            <section className="profile-ledger profile-security studio-account-section">
              <header>
                <p>{t("Безопасность аккаунта")}</p>
                <h2>{t("Пароль и доступ")}</h2>
              </header>
              <div className="ledger-single">
                <article>
                  <div>
                    <b>{t("Забыли пароль или хотите его заменить?")}</b>
                    <p>
                       {t("Мы отправим одноразовый код на привязанную почту. Старый пароль нигде не отображается и не передаётся.")} </p>
                  </div>
                  <Link
                    className="studio-button studio-button-primary"
                    href="/login?mode=reset"
                  >
                     {t("ВОССТАНОВИТЬ ПАРОЛЬ")} </Link>
                </article>
              </div>
            </section>
            <section id="profile-activity" className="profile-ledger profile-activity studio-account-section">
              <header>
                <p>{t("История аккаунта")}</p>
                <h2>{t("Последние действия")}</h2>
              </header>
              <div className="ledger-single">
                <article>
                  {activity.length ? (
                    <ul>
                      {activity.map((item, index) => (
                        <li key={`${item.createdAt}-${index}`}>
                          <div>
                            <b>{t(item.detail)}</b>
                            <small>
                              {item.source.toUpperCase()} ·{" "}
                              {dateTime.format(item.createdAt)}
                            </small>
                          </div>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <div className="ledger-empty">
                      <b>{t("История пока пуста")}</b>
                    </div>
                  )}
                </article>
              </div>
            </section>
            {donations.length > 0 && (
              <section className="profile-ledger studio-account-section">
                <header>
                  <p>{t("Поддержка проекта")}</p>
                  <h2>{t("Покупки")}</h2>
                </header>
                <div className="ledger-single">
                  <article>
                    <ul>
                      {donations.map((item, index) => (
                        <li key={`${item.createdAt}-${index}`}>
                          <div>
                            <b>{item.title}</b>
                            <small>{dateTime.format(item.createdAt)}</small>
                          </div>
                          <strong>
                            {new Intl.NumberFormat(locale, {
                              style: "currency",
                              currency: item.currency,
                            }).format(item.amountMinor / 100)}
                          </strong>
                        </li>
                      ))}
                    </ul>
                  </article>
                </div>
              </section>
            )}
          </>
        )}
      </section>
    </main>
  );
}

