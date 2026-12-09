// netlify/functions/save-data.mjs
import { getStore } from "@netlify/blobs";

export default async (request) => {
  const expectedToken = process.env.APP_API_TOKEN;
  const receivedToken = request.headers.get("x-api-token");

  if (!expectedToken) {
    return new Response(JSON.stringify({ error: "Server misconfigured: APP_API_TOKEN not set" }), { status: 500 });
  }
  if (!receivedToken || receivedToken !== expectedToken) {
    return new Response(JSON.stringify({ error: "Unauthorized" }), { status: 401 });
  }

  if (request.method !== "POST") {
    return new Response(JSON.stringify({ error: "Method not allowed" }), { status: 405 });
  }

  try {
    const data = await request.json();
    if (!Array.isArray(data)) {
      return new Response(JSON.stringify({ error: "Invalid payload: expected array" }), { status: 400 });
    }
    const rev=request.headers.get("x-assessment-revision");
    if(!rev)return new Response('Herlaad de pagina om de huidige scores te laden.',{status:428});
    const store=getStore({name:"nhl-assessment",consistency:"strong"});
    const result=await store.setJSON("apps",data,rev==="empty"?{onlyIfNew:true}:{onlyIfMatch:rev});
    if(!result.modified)return new Response('De gegevens werden intussen gewijzigd.',{status:409});
    const readback=await store.getWithMetadata("apps",{type:"json"});
    if(!readback?.etag||JSON.stringify(readback.data)!==JSON.stringify(data))return new Response('Opslag niet bevestigd.',{status:409});
    return new Response(JSON.stringify({ ok: true }), {
      status: 200,
      headers: { "Content-Type": "application/json", "Cache-Control":"no-store", "X-Assessment-Revision":readback.etag },
    });
  } catch (err) {
    return new Response(JSON.stringify({ error: err.message }), { status: 500 });
  }
};

export const config = { path: "/api/save-data" };
