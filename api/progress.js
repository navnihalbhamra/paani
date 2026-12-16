import { readJson, totalForDay } from "./_lib/store.js";

export async function GET(request) {
  const handle = new URL(request.url).searchParams.get("handle") || "";
  if (!/^[a-zA-Z0-9_-]{1,80}$/.test(handle))
    return Response.json(null, { status: 400 });
  const data = await readJson(`slugs/${handle}.json`).catch(() => null);
  if (!data || !data.shared) return Response.json(null);
  return Response.json({
    total: totalForDay(data.logs, data.zone || "UTC"),
    goal: data.goal,
  });
}
