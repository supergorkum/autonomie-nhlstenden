import { getStore } from '@netlify/blobs';
import { fromCook,geldig,fromOwnPage,noCache } from '../shared/gast-auth.mjs';
import { gastWeergave,nieuweScore } from '../shared/gast-scores.mjs';
const json=(data,status=200)=>Response.json(data,{status,headers:noCache});
export default async req=>{
 if(!await geldig(fromCook(req),process.env.ANHL_GAST_CODE_SHA256))return json({error:'Geen gasttoegang'},401);
 if(req.method!=='GET'&&(req.method!=='PATCH'||!fromOwnPage(req)))return json({error:'Niet toegestaan'},403);
 try {
   const store=getStore({name:'nhl-assessment',consistency:'strong'});
   const entry=await store.getWithMetadata('apps',{type:'json'});
   if(!entry||!Array.isArray(entry.data)) return json({error:'Geen gegevens beschikbaar'},503);
   if(req.method==='GET')return json(gastWeergave(entry.data));
   if(!req.headers.get('content-type')?.startsWith('application/json')||Number(req.headers.get('content-length'))>1024)return json({error:'Ongeldig verzoek'},400);
   const rd=req.body?.getReader(); if(!rd)return json({error:'Ongeldig verzoek'},400);
   let body='',n=0;const te=new TextDecoder();
   for(;;){const {done,value}=await rd.read();if(done)break;n+=value.length;if(n>1024){await rd.cancel();return json({error:'Ongeldig verzoek'},400);}body+=te.decode(value,{stream:true});}body+=te.decode();
   let data;try{data=JSON.parse(body)}catch{return json({error:'Ongeldige JSON'},400);}
   const p=nieuweScore(entry.data,data);
   if(p.status!==200)return json({error:p.status===409?'De score is intussen gewijzigd':'Ongeldige score of applicatie'},p.status);
   const result=await store.setJSON('apps',p.apps,{onlyIfMatch:entry.etag});
   if(!result.modified)return json({error:'De gegevens zijn intussen gewijzigd'},409);
   const check=await store.get('apps',{type:'json'});
   if(check?.find(a=>a.id===data.id)?.scores?.[data.key]!==data.value)return json({error:'De opslag kon niet worden bevestigd'},409);
   return json({ok:true});
 }catch {return json({error:'Opslag is niet beschikbaar'},503);}
};
export const config={path:'/api/gast-scores'};
