import {translatedMetadata} from '../i18n/server';

import {serverTranslator} from '../i18n/server';
import Link from 'next/link';
import {ExperienceFrame,SectionTitle,VisualCover} from '../platform/visual-primitives';
const pageMetadata = { title: 'Community' };
export async function generateMetadata(){return translatedMetadata(pageMetadata)}
export default async function Community() {
 const t = await serverTranslator();

  return <ExperienceFrame section="community"><SectionTitle label={t("COMMUNITY / ЛЮДИ NEXUS")} title={t("Здесь играют вместе.")}/><section className="nx-community-banner" data-reveal><span className="nx-eyebrow">{t("НАЙДИ СВОИХ")}</span><h2>{t("За каждым миром —")}<br/>{t("свои люди.")}</h2><p>{t("Обсуждай идеи, находи команду и делись тем, что создаёшь.")}</p><nav aria-label={t("Социальные каналы")}><a href="https://discord.gg/7f2XJXGCwA">Discord ↗</a><a href="https://t.me/+UtquhK9n3kdjZGMy">Telegram ↗</a><Link href="/creators">{t("Авторы NEXUS ↗")}</Link></nav></section>
  <div className="nx-social-grid"><section data-reveal><h2>{t("Жизнь сообщества")}</h2><div className="nx-pulse"><Link href="/chronicle"><span className="nx-pulse-icon">↗</span><span><strong>{t("Хроника NEXUS")}</strong><small>{t("Истории и события мира")}</small></span><b>→</b></Link><Link href="/nations"><span className="nx-pulse-icon">◇</span><span><strong>{t("Поселения и государства")}</strong><small>{t("Найди сообщество со своей историей")}</small></span><b>→</b></Link><Link href="/stories/apply"><span className="nx-pulse-icon">+</span><span><strong>{t("Создавай вместе с нами")}</strong><small>{t("Заявка для авторов и творческих команд")}</small></span><b>→</b></Link></div></section><aside className="nx-social-empty" data-reveal><span aria-hidden="true">◎</span><h2>{t("Твой круг")}</h2><p>{t("Друзья и личная лента появятся здесь после подключения социальных функций. Сейчас общение доступно в Discord и Telegram.")}</p><Link href="/profile">{t("Открыть свой профиль ↗")}</Link></aside></div>
  <VisualCover href="/creators" image="/media/city-mansion-hd.webp" label={t("АВТОРЫ NEXUS")} title={t("Люди, которые строят миры")} detail={t("Познакомься с творческой частью сообщества.")}/></ExperienceFrame>;
}
