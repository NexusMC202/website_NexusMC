"use client";
import {LanguageToggle} from '../i18n/provider';
import {useI18n} from '../i18n/provider';


import Link from 'next/link';
import {ThemeToggle} from './theme';
import { usePathname } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { navigationDestinations, platformNavigation } from './navigation';

type Session = { state: 'loading' | 'guest' | 'authenticated' | 'unavailable'; nick?: string };

export function NexusAppShell({ light = false }: { light?: boolean }) {
 const {locale,t} = useI18n();

  const pathname = usePathname();
  const [menu, setMenu] = useState(false);
  const [panel, setPanel] = useState<'search' | 'notifications' | null>(null);
  const [query, setQuery] = useState('');
  const [session, setSession] = useState<Session>({ state: 'loading' });
  const [retry, setRetry] = useState(0);
  const dialog = useRef<HTMLDialogElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const returnFocus = useRef<HTMLElement | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    const timeout=setTimeout(()=>{controller.abort();setSession({state:'unavailable'})},8000);
    fetch('/api/auth/session', { cache: 'no-store', signal: controller.signal })
      .then(async response => {
        if (response.status === 401) return { state: 'guest' } as Session;
        if (!response.ok) throw new Error('session unavailable');
        const value = await response.json() as { authenticated?: boolean; user?: { minecraftNick?: unknown } };
        return value.authenticated && typeof value.user?.minecraftNick === 'string'
          ? { state: 'authenticated', nick: value.user.minecraftNick } as Session
          : { state: 'guest' } as Session;
      })
      .then(setSession)
      .catch(() => { if (!controller.signal.aborted) setSession({ state: 'unavailable' }); })
      .finally(()=>clearTimeout(timeout));
    return () => {clearTimeout(timeout);controller.abort()};
  }, [pathname, retry]);

  useEffect(() => {
    if (!panel) return;
    returnFocus.current = document.activeElement as HTMLElement;
    const modal = dialog.current;
    modal?.showModal();
    if (panel === 'search') input.current?.focus();
    return () => { modal?.close(); returnFocus.current?.focus(); };
  }, [panel]);

  useEffect(() => {
    const shortcut = (event: KeyboardEvent) => {
      if (!event.isComposing && (event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault(); setPanel('search');
      }
      if (event.key === 'Escape') setMenu(false);
    };
    const closeNavigation = () => { setMenu(false); setPanel(null); };
    document.addEventListener('nexus:navigate', closeNavigation);
    window.addEventListener('popstate', closeNavigation);
    document.addEventListener('keydown', shortcut);
    return () => {
      document.removeEventListener('keydown', shortcut);
      document.removeEventListener('nexus:navigate', closeNavigation);
      window.removeEventListener('popstate', closeNavigation);
    };
  }, []);

  const results = navigationDestinations.filter(item => `${t(item.label)} ${t(item.description)} ${item.label} ${item.description}`.toLocaleLowerCase(locale).includes(query.toLocaleLowerCase(locale).trim()));
  return <header className="nx-shell" data-legacy-tone={light ? 'light-content' : 'dark-content'}>
    {platformNavigation.some(item => pathname === item.href) && <a className="nx-skip" href="#nx-content">{t("К содержимому")}</a>}
    <Link href="/" className="nx-brand" aria-label={t("NEXUS — главная")}><span aria-hidden="true">◇</span><strong>NEXUS<small>ForceCore Production</small></strong></Link>
    <button className="nx-menu nx-control" aria-expanded={menu} aria-controls="nx-navigation" onClick={() => setMenu(!menu)}>{t("Меню")}</button>
    <nav id="nx-navigation" aria-label={t("Основная навигация")} className={menu ? 'nx-nav is-open' : 'nx-nav'}>
      {platformNavigation.map(item => <Link key={item.href} href={item.href} aria-current={pathname.startsWith(item.href) ? 'page' : undefined} onClick={() => setMenu(false)}>{t(item.label)}</Link>)}
      <Link href="/download" aria-current={pathname === '/download' ? 'page' : undefined} onClick={() => setMenu(false)}>{t("Лаунчер ↗")}</Link>
      <Link href="/support" aria-current={pathname === '/support' ? 'page' : undefined} onClick={() => setMenu(false)}>{locale==='en'?'Support':'Поддержка'}</Link>
    </nav>
    <div className="nx-actions"><ThemeToggle/><LanguageToggle/>
      <button className="nx-control nx-search-trigger" onClick={() => setPanel('search')} aria-label={t("Поиск по разделам NEXUS")}>{t("Поиск")} <kbd>Ctrl K</kbd></button>
      <button className="nx-control" onClick={() => setPanel('notifications')} aria-label={t("Уведомления")}><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true"><path d="M6 9a6 6 0 0 1 12 0v6l2 3H4l2-3V9ZM10 21h4" /></svg></button>
      {session.state === 'loading' ? <span className="nx-session" role="status">{t("Загрузка…")}</span> : session.state === 'unavailable'
        ? <span className="nx-auth-fallback" title={t("Статус сессии сейчас недоступен")}><Link href="/login">{t("Войти")}</Link><button aria-label={t("Повторить проверку аккаунта")} onClick={() => { setSession({state:'loading'}); setRetry(retry + 1); }}>↻</button></span>
        : session.state === 'authenticated' ? <Link className="nx-account" href="/profile"><span className="nx-account-avatar" aria-hidden="true">{session.nick?.slice(0,1).toUpperCase()}</span>{session.nick || t("Аккаунт")} <span aria-hidden="true">↗</span></Link> : <span className="nx-auth-fallback"><Link href="/login">{t("Войти")}</Link></span>}
      {session.state === 'authenticated' && <Link className="nx-control" href="/profile/customize" aria-label={t("Настройки профиля")}>⚙</Link>}
    </div>
    <dialog ref={dialog} className="nx-dialog" aria-labelledby="nx-dialog-title" onCancel={() => setPanel(null)} onClose={() => setPanel(null)}>
      <div className="nx-dialog-head"><h2 id="nx-dialog-title">{panel === 'search' ? t("Куда отправимся?") : t("Уведомления")}</h2><button className="nx-control" onClick={() => setPanel(null)} aria-label={t("Закрыть")}>✕</button></div>
      {panel === 'search' ? <>
        <label className="nx-search-label" htmlFor="nx-section-search">{t("Поиск по разделам")}</label>
        <div className="nx-search-field"><input id="nx-section-search" ref={input} value={query} onChange={event => setQuery(event.target.value)} placeholder={t("Атлас, проекты, лаунчер…")} type="search" autoComplete="off" />{query && <button className="nx-control" aria-label={t("Очистить поиск")} onClick={() => {setQuery(''); input.current?.focus();}}>✕</button>}</div>
        <p className="nx-muted">{t("Сейчас доступны разделы сайта. Поиск пользователей и проектов появится после подключения каталога.")}</p>
        <div className="nx-search-results" aria-label={t("Найденные разделы")}>{results.map(item => <Link href={item.href} key={item.href} onClick={() => setPanel(null)}><strong>{t(item.label)}</strong><span>{t(item.description)}</span><b aria-hidden="true">↗</b></Link>)}</div>
        {results.length === 0 && <p role="status">{t("Раздел не найден. Попробуйте «мир» или «лаунчер».")}</p>}
      </> : <div className="nx-notice"><span className="nx-eyebrow">{t("COMMUNITY / В РАЗРАБОТКЕ")}</span><p>{t("Уведомления ещё не подключены.")}</p><p className="nx-muted">{t("Здесь появятся запросы в друзья, обновления проектов и сообщения NEXUS.")}</p></div>}
    </dialog>
  </header>;
}

