'use client';
import {usePathname} from 'next/navigation';
import {SiteHeader} from '../components';
const publicRoutes=new Set(['/','/discover','/community','/creator','/projects','/download','/profile','/support']);
/** One persistent header keeps session controls and navigation stable during public transitions. */
export function NexusPublicHeader(){const pathname=usePathname();return publicRoutes.has(pathname)?<SiteHeader/>:null;}
