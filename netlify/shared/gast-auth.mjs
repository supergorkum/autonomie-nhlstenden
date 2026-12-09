const COOKIE='__Host-anhl-gast';
const legacy=/^[a-f0-9]{32}$/;
const phrase=/^[a-z]{4,8}(?:-[a-z]{4,8}){4}$/;
function normaliseer(value) {
 if(typeof value!=='string'||value.length>64)return '';
 const input=value.trim().toLowerCase().replace(/[ \t-]+/g,'-');
 return legacy.test(input)||phrase.test(input)?input:'';
}
export function fromCook(req) {
 const raw=(req.headers.get('cookie')||'').match(/(?:^|;\s*)__Host-anhl-gast=([a-z0-9-]{1,64})(?:;|$)/)?.[1];
 return normaliseer(raw);
}
export async function geldig(code,digest) {
 const input=normaliseer(code);
 if(!input||!(/^[a-f0-9]{64}$/.test(digest||'')))return false;
 const a=new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(input)));
 let diff=0; for(let i=0;i<32;i++)diff|=a[i]^parseInt(digest.slice(2*i,2*i+2),16); return diff===0;
}
// De code verloopt niet. Anders dan de code verloopt de browsersessie wel.
export function cookie(code) {
 const value=normaliseer(code);
 if(!value)throw new TypeError('Ongeldige sessiewaarde');
 return COOKIE+'='+value+'; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=43200';
}
export const noCache={'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'};
export const fromOwnPage=req=>req.headers.get('origin')===new URL(req.url).origin;
