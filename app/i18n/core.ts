export type Locale = 'ru' | 'en';
export const languageKey = 'nexus-language';
export const languageCookie = 'nexus_locale';
export function validLocale(value: unknown): Locale { return value === 'en' ? 'en' : 'ru'; }
export function localeFromCookie(cookie:string|null):Locale{return validLocale(cookie?.match(/(?:^|;\s*)nexus_locale=(ru|en)(?:;|$)/)?.[1])}
export type Dictionary = Record<string, {ru: string; en: string}>;
export function makeTranslator(dictionary: Dictionary, locale: Locale) {
  const templates=Object.entries(dictionary).filter(([key])=>/\{\w+\}/.test(key)).map(([key,entry])=>{
    const names:string[]=[];const pattern=key.split(/(\{\w+\})/).map(part=>{if(/^\{\w+\}$/.test(part)){names.push(part.slice(1,-1));return '(.+?)'}return part.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')}).join('');
    return {entry,names,pattern:new RegExp('^'+pattern+'$')};
  });
  return (source: string, values?: Record<string, string | number>): string => {
    const entry = dictionary[source];
    let result = entry ? entry[locale] : source;
    if(!entry&&!values){for(const template of templates){const match=source.match(template.pattern);if(match){result=template.entry[locale];values=Object.fromEntries(template.names.map((name,index)=>[name,match[index+1]]));break}}}
    if (values) result = result.replace(/\{(\w+)\}/g, (match, key) => String(values[key] ?? match));
    return result;
  };
}
