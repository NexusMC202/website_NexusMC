import ru from './ru.json';
import en from './en.json';
import type {Dictionary} from './core';
export const dictionary:Dictionary={};
for(const namespace of Object.keys(ru) as (keyof typeof ru)[]){
 const russian=ru[namespace] as Record<string,string>,english=en[namespace] as Record<string,string>;
 for(const source of Object.keys(russian))dictionary[source]={ru:russian[source],en:english[source]};
}
