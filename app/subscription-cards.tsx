"use client";
import {checkoutOperation} from './checkout-operation';
import {useI18n} from './i18n/provider';


import { useEffect, useMemo, useState } from "react";

type Plan = {
  id: string;
  display_name: string;
  description: string;
  price_minor: number;
  currency: string;
  period: string;
  badge: string;
  accent_color: string;
  benefits: string[];
};
type Product = {
  id: string;
  display_name: string;
  description: string;
  price_minor: number;
  currency: string;
  category: string;
  rarity: string;
  storeStatus: string;
  owned: boolean;
  metadata: Record<string, unknown>;
};
type DisplayCurrency = "KGS" | "RUB" | "USD" | "EUR";

const CURRENCIES: Array<{ id: DisplayCurrency; title: string }> = [
  { id: "RUB", title: "₽ RUB" },
];
const KGS_RATE: Record<DisplayCurrency, number> = {
  KGS: 1,
  RUB: 0.97,
  USD: 0.0114,
  EUR: 0.0098,
};
const CATEGORY_NAMES: Record<string, string> = {
  ALL: "ВСЕ ТОВАРЫ",
  ВСЕ: "ВСЕ ТОВАРЫ",
  NICKNAME_DESIGN: "ДИЗАЙН НИКА",
  TAGS: "ТЕГИ",
  MINECRAFT_ITEMS: "ПРЕДМЕТЫ",
  SERVER_SERVICES: "УСЛУГИ СЕРВЕРА",
  PLAYER_EFFECTS: "ЧАСТИЦЫ",
  PETS: "ПИТОМЦЫ",
};

function money(value: number, sourceCurrency: string, target: DisplayCurrency,locale="ru") {
  const converted =
    sourceCurrency === target ? value / 100 : (value * KGS_RATE[target]) / 100;
  return new Intl.NumberFormat(locale, {
    style: "currency",
    currency: target,
    maximumFractionDigits: target === "KGS" || target === "RUB" ? 0 : 2,
  }).format(converted);
}

async function checkout(payload: Record<string, string>) {
  const response = await checkoutOperation(payload);
  const data = (await response.json()) as {
    checkoutUrl?: string;
    message?: string;
    error?: string;
  };
  if (response.status === 401) {
    location.href = "/login";
    return;
  }
  if (data.checkoutUrl) {
    location.href = data.checkoutUrl;
    return;
  }
  throw new Error(data.message || data.error || "Не удалось начать оплату");
}

export function CurrencySelector({
  value,
  onChange,
}: {
  value: DisplayCurrency;
  onChange: (currency: DisplayCurrency) => void;
}) {
 const {t} = useI18n();

  return (
    <section className="store-toolbar" aria-label={t("Настройки магазина")}>
      <div>
        <small>{t("ВАЛЮТА МАГАЗИНА")}</small>
        <strong>{t("Цены во всех карточках")}</strong>
      </div>
      <label>
        <span>{t("ВАЛЮТА")}</span>
        <select
          value={value}
          onChange={(event) => onChange(event.target.value as DisplayCurrency)}
        >
          {CURRENCIES.map((currency) => (
            <option value={currency.id} key={currency.id}>
              {currency.title}
            </option>
          ))}
        </select>
      </label>
    </section>
  );
}

export function StorefrontCards() {
  const [currency, setCurrency] = useState<DisplayCurrency>("RUB");
  useEffect(() => {
    const saved = localStorage.getItem(
      "nexus-store-currency",
    ) as DisplayCurrency | null;
    if (saved && CURRENCIES.some((item) => item.id === saved))
      setTimeout(()=>setCurrency(saved),0);
  }, []);
  const change = (next: DisplayCurrency) => {
    setCurrency(next);
    localStorage.setItem("nexus-store-currency", next);
  };
  return (
    <>
      <CurrencySelector value={currency} onChange={change} />
      <CosmeticCards currency={currency} />
    </>
  );
}

export function SubscriptionCards({
  compact = false,
  currency = "KGS",
}: {
  compact?: boolean;
  currency?: DisplayCurrency;
}) {
 const {locale,t,message:messageText} = useI18n();

  const [plans, setPlans] = useState<Plan[]>([]),
    [error, setError] = useState("");
  useEffect(() => {
    fetch("/api/store/subscriptions")
      .then((r) => r.json() as Promise<{ plans?: Plan[] }>)
      .then((d) => setPlans(d.plans || []))
      .catch(() => setError("Каталог подписок временно недоступен"));
  }, []);
  return (
    <div className={`subscription-grid ${compact ? "compact" : ""}`}>
      {error && <p>{messageText(error)}</p>}
      {plans.map((plan, index) => (
        <article
          className="subscription-card"
          style={{ "--tone": plan.accent_color } as React.CSSProperties}
          key={plan.id}
        >
          <span>{String(index + 1).padStart(2, "0")}</span>
          <div className="plan-gem">N</div>
          <h2>{plan.display_name}</h2>
          <strong>
            {money(plan.price_minor, plan.currency, currency,locale)}  {t("/ месяц")} </strong>
          <p>{plan.description}</p>
          <ul>
            {(plan.benefits || []).map((item) => (
              <li key={item}>◇ {item}</li>
            ))}
          </ul>
          <em>{plan.badge}</em>
          <button
            onClick={() =>
              checkout({ planId: plan.id, billingPeriod: "MONTHLY" }).catch(
                (e) => setError(e.message),
              )
            }
          >
             {t("ОФОРМИТЬ ↗")} </button>
        </article>
      ))}
    </div>
  );
}

export function CosmeticCards({
  currency = "KGS",
}: {
  currency?: DisplayCurrency;
}) {
 const {locale,t,message:messageText} = useI18n();

  const [products, setProducts] = useState<Product[]>([]),
    [category, setCategory] = useState("ВСЕ"),
    [message, setMessage] = useState(""),
    [filterOpen, setFilterOpen] = useState(false),
    [serverId, setServerId] = useState("main");
  useEffect(() => {
    fetch("/api/store/products")
      .then((r) => r.json() as Promise<{ products?: Product[] }>)
      .then((d) => setProducts(d.products || []))
      .catch(() => setMessage("Каталог временно недоступен"));
  }, []);
  const serverProducts = products.filter((product) =>
    ["NICKNAME_DESIGN", "TAGS"].includes(product.category) || serverId === "main",
  );
  const categories = useMemo(
    () => ["ВСЕ", ...Array.from(new Set(serverProducts.map((p) => p.category)))],
    [serverProducts],
  );
  const visible =
    category === "ВСЕ"
      ? serverProducts
      : serverProducts.filter((product) => product.category === category);
  const choose = (next: string) => {
    setCategory(next);
    setFilterOpen(false);
  };
  return (
    <section className="cosmetic-store">
      <header>
        <div>
          <p>{t("NEXUS STORE / ONE-TIME PURCHASE")}</p>
          <h2>{t("ТОВАРЫ И УСЛУГИ")}</h2>
        </div>
        <div className="store-filter-control">
          <button
            className={filterOpen ? "active" : ""}
            onClick={() => setFilterOpen((value) => !value)}
            aria-expanded={filterOpen}
          >
            <b>▼</b>  {t("ФИЛЬТР")} <span>{t(CATEGORY_NAMES[category] || category)}</span>
          </button>
          {filterOpen && (
            <nav className="store-filter-menu">
              {categories.map((item) => (
                <button
                  className={item === category ? "active" : ""}
                  onClick={() => choose(item)}
                  key={item}
                >
                  {t(CATEGORY_NAMES[item] || item)}
                </button>
              ))}
            </nav>
          )}
        </div>
      </header>
      <div className="store-server-tabs" aria-label={t("Выберите сервер")}>
        {[["main","GearMorph"],["building","Archvale"],["pinewood","Pinewood"],["elderfall","Elderfall"]].map(([id,name])=><button type="button" className={serverId===id?"active":""} onClick={()=>{setServerId(id);setCategory("ВСЕ")}} key={id}><small>{t("СЕРВЕР")}</small><b>{name}</b><span>{serverId===id?t("Выбран"):t("Открыть донат")}</span></button>)}
      </div>
      <p className="store-server-note">{t("Ник, тег и остальные товары приобретаются отдельно для выбранного сервера.")}</p>
      {message && <p className="store-message">{messageText(message)}</p>}
      <div>
        {visible.map((product) => (
          <article
            className={`rarity-${product.rarity.toLowerCase()}`}
            key={product.id}
          >
            <small>
              {product.rarity} ·{" "}
              {t(CATEGORY_NAMES[product.category] || product.category)}
            </small>
            <div
              className="product-preview"
              style={
                typeof product.metadata.gradient === "string"
                  ? { background: product.metadata.gradient }
                  : undefined
              }
            />
            <h3>{product.display_name}</h3>
            <p>{product.description}</p>
            <strong>
              {money(product.price_minor, product.currency, currency,locale)}
            </strong>
            <button
              disabled={product.owned || product.storeStatus !== "AVAILABLE"}
              onClick={() =>
                checkout({ productId: product.id, serverId }).catch((e) =>
                  setMessage(e.message),
                )
              }
            >
              {product.owned
                ? t("КУПЛЕНО")
                : product.storeStatus === "COMING_SOON"
                  ? t("СКОРО")
                  : t("КУПИТЬ ↗")}
            </button>
          </article>
        ))}
      </div>
    </section>
  );
}
