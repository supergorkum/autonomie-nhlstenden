const COOKIE='__Host-anhl-gast';
const pattern=/^[a-f0-9]{32}$/;
export function fromCook(req) {
 return (req.headers.get('cookie')||'').match(/(?:^|;\s*)__Host-anhl-gast=([a-f0-9]{32})(?:;|$)/)?.[1];
}
export async function geldig(code,digest) {
 if(typeof code!=='string'||!pattern.test(code)||!(/^[a-f0-9]{64}$/.test(digest||'')))return false;
 const a=new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(code)));
 let diff=0; for(let i=0;i<32;i++)diff|=a[i]^parseInt(digest.slice(2*i,2*i+2),16); return diff===0;
}
// De code verloopt niet. Anders dan de code verloopt de browsersessie wel.
export function cookie(code) { return COOKIE+'='+code+'; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=43200'; }
export const noCache={'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'};
export const fromOwnPage=req=>req.headers.get('origin')===new URL(req.url).origin;
