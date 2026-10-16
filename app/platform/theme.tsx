'use client';
import {useI18n} from '../i18n/provider';
import {useSyncExternalStore} from 'react';
export type NexusTheme='light'|'obsidian';
export const themeKey='nexus.theme';
function snapshot():NexusTheme{return document.documentElement.dataset.theme==='obsidian'?'obsidian':'light'}
function subscribe(notify:()=>void){const changed=()=>notify();const storage=(e:StorageEvent)=>{if(e.key!==themeKey&&e.key!==null)return;applyTheme(e.newValue==='obsidian'?'obsidian':'light',false)};window.addEventListener('nexus:theme',changed);window.addEventListener('storage',storage);return()=>{window.removeEventListener('nexus:theme',changed);window.removeEventListener('storage',storage)}}
export function applyTheme(theme:NexusTheme,persist=true){document.documentElement.dataset.theme=theme;document.documentElement.classList.add('nx-theme-transition');if(persist)try{localStorage.setItem(themeKey,theme)}catch{/* Session choice still works when storage is unavailable. */}window.dispatchEvent(new Event('nexus:theme'))}
export function useNexusTheme(){return useSyncExternalStore(subscribe,snapshot,()=> 'light' as NexusTheme)}
export function ThemeToggle(){const {t}=useI18n();const theme=useNexusTheme();return <button className="nx-control nx-theme-toggle" type="button" aria-label={t('Тема: {theme}. Переключить на {next}',{theme:theme==='obsidian'?'Obsidian':'Light',next:theme==='obsidian'?'Light':'Obsidian'})} aria-pressed={theme==='obsidian'} onClick={()=>applyTheme(theme==='obsidian'?'light':'obsidian')}><span aria-hidden="true">{theme==='obsidian'?'◐':'◑'}</span><span>{theme==='obsidian'?'Obsidian':'Light'}</span></button>}
