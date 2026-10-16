
import {serverTranslator} from '../i18n/server';
import { SiteHeader } from "../components";
import { StorefrontCards } from "../subscription-cards";

export default async function DonatePage() {
 const t = await serverTranslator();

  return <main className="donate-page"><SiteHeader /><section className="donate-shell">
    <p>{t("SUPPORT NEXUS / COSMETICS ONLY")}</p><h1>{t("ПОДДЕРЖИТЕ ПРОЕКТ.")}<br />{t("НАСТРОЙТЕ ПРОФИЛЬ.")}</h1>
      <StorefrontCards />
    <small>{t("Подписки дают только косметику и не предоставляют OP, StaffCore-права или игровые преимущества.")}</small><div className="store-links"><a href="/profile/customize">{t("НАСТРОИТЬ ПРОФИЛЬ →")}</a><a href="/profile/purchases">{t("ИСТОРИЯ ПОКУПОК →")}</a></div>
  </section></main>;
}
