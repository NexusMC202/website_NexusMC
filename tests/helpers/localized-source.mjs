import fs from 'node:fs';
import ts from 'typescript';
const data=source=>'data:text/javascript;base64,'+Buffer.from(ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText).toString('base64');
const core=data(fs.readFileSync('app/i18n/core.ts','utf8'));
const ru=JSON.parse(fs.readFileSync('app/i18n/ru.json','utf8')),en=JSON.parse(fs.readFileSync('app/i18n/en.json','utf8')),dictionary={};for(const namespace of Object.keys(ru))for(const key of Object.keys(ru[namespace]))dictionary[key]={ru:ru[namespace][key],en:en[namespace][key]};
const messages=data('export const dictionary='+JSON.stringify(dictionary));
const mail=data(fs.readFileSync('app/i18n/mail.ts','utf8').replaceAll("from './core'",`from '${core}'`).replaceAll("from './dictionary'",`from '${messages}'`));
const transport=data(fs.readFileSync('db/serviceTransport.ts','utf8'));
export function localizedSource(source){source=source.replaceAll("from './serviceTransport'",`from '${transport}'`);return source.replaceAll('from "../app/i18n/mail"',`from '${mail}'`)}
