export const GAST_VRAGEN = new Set(['A1','A3','B1','C1','D1','E1','F1','G1','H1','2.1','2.2','2.3','4.1']);
export function gastWeergave(apps) {
 return apps.map(({id,name,cat,scores})=>({id,name,cat,scores:Object.fromEntries(Object.entries(scores||{}).filter(([k,v])=>GAST_VRAGEN.has(k)&&Number.isInteger(v)&&v>=1&&v<=5))}));
}
export function nieuweScore(apps, p) {
 if(!p||typeof p!=='object'||Object.keys(p).sort().join(',')!=='id,key,value,vorig'||
   typeof p.id!=='string'||!GAST_VRAGEN.has(p.key)||!Number.isInteger(p.value)||p.value<1||p.value>5||
   !Number.isInteger(p.vorig)||p.vorig<0||p.vorig>5)return {status:400};
 const target=apps.find(a=>a.id===p.id);
 if(!target)return {status:404};
 if((target.scores?.[p.key]||0)!==p.vorig)return {status:409};
 return {status:200,apps:apps.map(a=>a.id===p.id?{...a,scores:{...a.scores,[p.key]:p.value}}:a)};
}
