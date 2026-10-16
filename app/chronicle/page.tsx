
import {serverTranslator} from '../i18n/server';
import Link from "next/link";
import { FluxFooter, SiteHeader } from "../components";

export default async function ChroniclePage() {
 const t = await serverTranslator();

  return <main className="chronicle-page"><SiteHeader light />
    <section className="chronicle-head"><p>{t("OFFICIAL WORLD RECORD / SEASON II")}</p><h1>{t("ХРОНИКА")}<br /><i>NEXUS</i></h1><div><b>00</b><span>{t("ЗАПИСЕЙ")}<br />{t("В АРХИВЕ")}</span></div></section>
    <section className="empty-chronicle">
      <div className="empty-mark">?</div>
      <p className="kicker">{t("ARCHIVE IS WAITING")}</p><h2>{t("НОВОСТЕЙ")}<br />{t("ПОКА НЕТ.")}</h2>
      <p>{t("И это нормально: второй сезон ещё не написал свою историю. Создавайте государства, находите технологии, заключайте союзы и начинайте конфликты — значимые события попадут в официальную хронику.")}</p>
      <Link href="/login">{t("СОЗДАТЬ ПЕРВОЕ СОБЫТИЕ ↗")}</Link>
    </section>
    <section className="chronicle-examples"><header><span>{t("ПРИМЕРЫ БУДУЩИХ ЗАПИСЕЙ")}</span><b>{t("ЭТО НЕ РЕАЛЬНЫЕ НОВОСТИ")}</b></header><div><article><small>{t("DISCOVERY / EXAMPLE")}</small><h3>{t("Игроки открыли новую броню")}</h3></article><article><small>{t("NATION / EXAMPLE")}</small><h3>{t("На карте появился новый город")}</h3></article><article><small>{t("CONFLICT / EXAMPLE")}</small><h3>{t("Две державы начали войну")}</h3></article></div></section>
    <FluxFooter />
  </main>;
}
