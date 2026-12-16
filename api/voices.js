import { get, put } from "@vercel/blob";
import {
  baseLines,
  getCustomVoices,
  getUserRecord,
  requireUser,
  writeJson,
} from "./_lib/store.js";

export async function GET(request) {
  const id = new URL(request.url).searchParams.get("id") || "";
  if (!/^(English|Hindi|Punjabi|Hinglish)[0-2]$/.test(id))
    return new Response(null, { status: 404 });
  const custom = await getCustomVoices();
  const pathname = custom[id];
  if (!pathname) return new Response(null, { status: 404 });
  const res = await get(pathname, { access: "private", useCache: false });
  if (!res || res.statusCode !== 200 || !res.stream)
    return new Response(null, { status: 404 });
  return new Response(res.stream, {
    headers: {
      "Content-Type": "audio/mpeg",
      "Cache-Control": "public, max-age=300",
    },
  });
}

export async function POST(request) {
  try {
    const userId = await requireUser(request);
    const record = await getUserRecord(userId);
    if (record.role !== "owner" && record.role !== "admin")
      return Response.json({ error: "Forbidden" }, { status: 403 });

    const form = await request.formData();
    const id = String(form.get("id") || "");
    const file = form.get("file");
    if (!baseLines.some((l) => l.id === id))
      return Response.json({ error: "Invalid line" }, 400);
    if (!(file instanceof File) || file.size > 5000000)
      return Response.json({ error: "MP3 must be under 5 MB" }, 400);

    const pathname = `voices/${id}-${crypto.randomUUID()}.mp3`;
    await put(pathname, await file.arrayBuffer(), {
      access: "private",
      contentType: "audio/mpeg",
      allowOverwrite: true,
    });
    const custom = await getCustomVoices();
    custom[id] = pathname;
    await writeJson("voices/custom.json", custom);
    return Response.json({
      audio_path: `/api/voices?id=${encodeURIComponent(id)}`,
    });
  } catch (e) {
    return Response.json(
      { error: e.message || "Error" },
      { status: e.status || 500 },
    );
  }
}
