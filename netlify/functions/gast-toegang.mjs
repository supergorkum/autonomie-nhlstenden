import { geldig, cookie, fromOwnPage, noCache } from '../shared/gast-auth.mjs';
function formulier(fout=false,status=200){
 return new Response(`<!doctype html><html lang="nl"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Gasttoegang · Digitale Autonomie</title><style>body{background:#edf4ff;color:#162d6e;font:1rem system-ui;max-width:29rem;margin:10vh auto;padding:1rem}main{background:white;border-radius:1rem;padding:1.75rem;border-top:5px solid #26b5ae}input,button{box-sizing:border-box;font:inherit;width:100%;margin-top:.65rem;padding:.7rem;border-radius:.5rem}button{background:#162d6e;color:white;border:0}</style><main><h1>Digitale Autonomie</h1><p>Log in met je gastcode. Je kunt applicaties bekijken en scores invullen.</p>${fout?'<p role="alert">De gastcode is ongeldig.</p>':''}<form method="post"><label for="code">Gastcode</label><input id="code" name="code" type="password" maxlength="64" required autocomplete="off"><button>Inloggen</button></form></main></html>`,{status,headers:{...noCache,'Referrer-Policy':'same-origin','Content-Type':'text/html; charset=utf-8','Content-Security-Policy':"default-src 'none'; form-action 'self'; style-src 'unsafe-inline'; frame-ancestors 'none'"}});
}
export default async req=>{
 const digest=process.env.ANHL_GAST_CODE_SHA256;
 if(!digest)return new Response('Gasttoegang staat uit.',{status:404,headers:noCache});
 if(req.method==='GET')return formulier();
 if(req.method!=='POST'||!fromOwnPage(req))return formulier(true,403);
 if(!req.headers.get('content-type')?.startsWith('application/x-www-form-urlencoded')||Number(req.headers.get('content-length'))>256)return formulier(true,400);
 const rd=req.body?.getReader();
 if(!rd)return formulier(true,400);
 let body='',n=0;const te=new TextDecoder();
 for(;;){const {done,value}=await rd.read();if(done)break;n+=value.length;if(n>256){await rd.cancel();return formulier(true,400);}body+=te.decode(value,{stream:true});} body+=te.decode();
 const code=new URLSearchParams(body).get('code')?.trim().toLowerCase();
 if(!await geldig(code,digest))return formulier(true,403);
 return new Response(null,{status:303,headers:{...noCache,'Set-Cookie':cookie(code),Location:'/gast/'}});
};
export const config={path:'/gast/inloggen'};
