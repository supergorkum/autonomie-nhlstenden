// netlify/functions/load-data.mjs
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

  if (request.method !== "GET") {
    return new Response(JSON.stringify({ error: "Method not allowed" }), { status: 405 });
  }

  try {
    const store = getStore({name:"nhl-assessment",consistency:"strong"});
    const entry = await store.getWithMetadata("apps", { type: "json" });
    return new Response(JSON.stringify(entry?.data ?? []), {
      status: 200,
      headers: { "Content-Type": "application/json", "Cache-Control":"no-store", "X-Assessment-Revision":entry?.etag || "empty" },
    });
  } catch (err) {
    return new Response(JSON.stringify({ error: err.message }), { status: 500 });
  }
};

export const config = { path: "/api/load-data" };
