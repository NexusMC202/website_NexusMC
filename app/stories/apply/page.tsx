"use client";
import {useI18n} from '../../i18n/provider';

import Link from "next/link";
import { FormEvent, useState } from "react";
export default function ApplyPage(){
 const {t} = useI18n();
const [sent,setSent]=useState(false);function submit(e:FormEvent){e.preventDefault();setSent(true)}return <main className="apply-page"><Link href="/" className="back-link">{t("← ВЕРНУТЬСЯ В NEXUS")}</Link><section><p>{t("OPEN CREATOR SIGNAL")}</p><h1>{t("ТВОЙ")}<br /><i>{t("ГОЛОС")}</i></h1><p>{t("Рассказывайте о Nexus на YouTube или Twitch. После проверки канал появится в разделе историй.")}</p></section><form onSubmit={submit}><label>{t("ИМЯ ИЛИ НИК")}</label><input required/><label>{t("ССЫЛКА НА КАНАЛ")}</label><input type="url" required placeholder="https://"/><label>{t("ПЛАТФОРМА")}</label><select><option>YouTube</option><option>Twitch</option><option>{t("Другая")}</option></select><label>{t("РАССКАЖИТЕ О КАНАЛЕ")}</label><textarea rows={5}/><button>{sent?t("ЗАЯВКА ПОДГОТОВЛЕНА ✓"):t("ОТПРАВИТЬ ЗАЯВКУ ↗")}</button>{sent&&<p className="form-success">{t("Форма работает как интерфейс. Отправка администрации будет подключена вместе с панелью заявок.")}</p>}</form></main>}
