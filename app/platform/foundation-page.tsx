
import {serverTranslator} from '../i18n/server';
import Link from 'next/link';
import { SiteHeader } from '../components';

export async function FoundationPage({ title, category, description, links, note }: {
  title: string; category: string; description: string; note: string;
  links: { href: string; title: string; description: string }[];
}) {
 const t = await serverTranslator();

  return <main className="nx-foundation"><SiteHeader /><div className="nx-foundation-content" id="nx-content" tabIndex={-1}>
    <span className="nx-eyebrow">NEXUS / {t(category)}</span><h1>{t(title)}</h1><p className="nx-intro">{t(description)}</p>
    <nav className="nx-foundation-links" aria-label={t("Разделы {title}",{title:t(title)})}>{links.map(link => <Link href={link.href} key={link.href}><span>{t(link.title)}<small>{t(link.description)}</small></span><span aria-hidden="true">↗</span></Link>)}</nav>
    <p className="nx-foundation-note">{t(note)}</p><footer className="nx-foundation-footer">ForceCore Production · NEXUS WEB</footer>
  </div></main>;
}
