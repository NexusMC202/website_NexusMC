"use client";
import {useEffect} from 'react';
/** Existing session lifecycle only; locale rendering is owned by i18n/provider. */
export function LanguageRuntime(){useEffect(()=>{let counted=false;try{counted=!!sessionStorage.getItem('nexus-session-counted')}catch{}if(!counted){fetch('/api/auth/session',{method:'POST'}).then(response=>{if(response.status===401&&location.pathname!=='/login')location.href='/login?reason=session'}).catch(()=>{}).finally(()=>{try{sessionStorage.setItem('nexus-session-counted','1')}catch{}})}},[]);return null}