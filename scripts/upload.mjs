import { createClient } from "@supabase/supabase-js";
import { readFileSync } from "node:fs";
import lines from "../lines.json" with { type: "json" };
const db = createClient(
  process.env.SUPABASE_URL,
  process.env.SUPABASE_SERVICE_ROLE_KEY,
);
for (const [pack, entries] of Object.entries(lines)) {
  for (const [i, text] of entries.entries()) {
    const id = pack + i,
      audio_path = id + ".mp3";
    const { error } = await db.storage
      .from("voices")
      .upload(audio_path, readFileSync("public/audio/" + audio_path), {
        contentType: "audio/mpeg",
        upsert: true,
      });
    if (error) throw error;
    const result = await db
      .from("voice_lines")
      .upsert({ id, pack, text, audio_path }, { ignoreDuplicates: true });
    if (result.error) throw result.error;
  }
}
