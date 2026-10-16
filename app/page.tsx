import {translatedMetadata} from './i18n/server';
import type { Metadata } from 'next';
import { NexusHomeExperience } from './light-home';

const pageMetadata: Metadata = { title: 'NEXUS — игровая экосистема', description: 'Найди мир, проект, автора или сборку в экосистеме NEXUS.' };
export async function generateMetadata(){return translatedMetadata(pageMetadata)}
export default function Home() { return <NexusHomeExperience />; }
