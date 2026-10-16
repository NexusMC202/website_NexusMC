import {translatedMetadata} from '../i18n/server';
import type {ReactNode} from 'react';
const pageMetadata={title:'Профиль',description:'Личный профиль и оформление игрока NEXUS.'};
export async function generateMetadata(){return translatedMetadata(pageMetadata)}
export default function ProfileLayout({children}:{children:ReactNode}){return children;}
