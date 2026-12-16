import { test, after } from "node:test";
import assert from "node:assert/strict";
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
const db = new PGlite();
after(() => db.close());
const sql = async (s) => (await db.query(s)).rows;
const uid = "11111111-1111-1111-1111-111111111111",
  other = "22222222-2222-2222-2222-222222222222";
await db.exec(
  `create role authenticated;create role anon;create role service_role bypassrls;
create schema auth;grant usage on schema auth to authenticated,anon;
create table auth.users(id uuid primary key);
create function auth.uid() returns uuid language sql as $$select current_setting('app.uid')::uuid$$;
create publication supabase_realtime;
create schema storage;
create table storage.buckets(id text,name text,public boolean,file_size_limit int,allowed_mime_types text[]);
create table storage.objects(bucket_id text);
` +
    readFileSync("supabase/schemas/paani.sql", "utf8") +
    `
insert into auth.users values ('${uid}'),('${other}');set app.uid='${uid}';
insert into voice_lines select 'Hindi'||i,'Hindi','hi',null,false from generate_series(0,2)i;`,
);
test("local awake window, quiet hours, interval, goal, overnight and DST", async () => {
  for (const [time, z, start, end, last, total, expected] of [
    ["02:30", "Asia/Kolkata", "08:00", "22:00", 60, 0, true],
    ["02:29", "Asia/Kolkata", "08:00", "22:00", 60, 0, false],
    ["16:30", "Asia/Kolkata", "08:00", "22:00", 60, 0, false],
    ["12:00", "UTC", "08:00", "22:00", 59, 0, false],
    ["12:00", "UTC", "08:00", "22:00", 60, 2000, false],
    ["01:00", "UTC", "22:00", "06:00", 65, 0, true],
    ["12:00", "UTC", "22:00", "06:00", 65, 0, false],
    ["12:00", "America/New_York", "08:00", "22:00", 65, 0, true],
  ]) {
    const [{ due }] = await sql(
      `select private.due(t,'${z}','${start}','${end}',60,t-interval '${last} minutes',${total},2000) due from (select '2026-07-01 ${time}+00'::timestamptz t)x`,
    );
    assert.equal(due, expected);
  }
});
test("sandbox receipts only unlock the test account for one hour", async () => {
  await db.exec("set role authenticated");
  await assert.rejects(
    sql(
      `insert into sandbox_receipts(session_id,user_id) values ('fake','${uid}')`,
    ),
  );
  await db.exec(
    `reset role;insert into sandbox_receipts(session_id,user_id) values ('sandbox','${uid}');set role authenticated`,
  );
  assert.deepEqual(await sql("select unlocked()"), [{ unlocked: true }]);
  assert.deepEqual(await sql("select * from purchases"), []);
  await db.exec(
    "reset role;update sandbox_receipts set received_at=now()-interval '61 minutes';set role authenticated",
  );
  assert.deepEqual(await sql("select unlocked()"), [{ unlocked: false }]);
  await db.exec("reset role");
});
test("unpaid blocked, owner exempt, paid access scoped and sharing opt-in", async () => {
  await db.exec("set role authenticated");
  assert.deepEqual(await sql("select unlocked()"), [{ unlocked: false }]);
  assert.deepEqual(
    await sql("update profiles set goal=250 returning goal"),
    [],
  );
  await assert.rejects(sql("select * from claim_reminders()"));
  await assert.rejects(
    sql(`insert into purchases(user_id,session_id) values('${uid}','fake')`),
  );
  await db.exec(
    `reset role;insert into user_roles values('${uid}','owner');set role authenticated`,
  );
  assert.deepEqual(await sql("select unlocked()"), [{ unlocked: true }]);
  assert.equal((await sql("select * from profiles")).length, 1);
  await db.exec(
    `reset role;delete from user_roles;insert into purchases(user_id,session_id) values('${uid}','test');set role authenticated`,
  );
  assert.deepEqual(await sql("select unlocked()"), [{ unlocked: true }]);
  await db.exec(
    `insert into intake_logs(user_id,ml,target) values('${uid}',250,2000)`,
  );
  await assert.rejects(
    sql(
      `insert into intake_logs(user_id,ml,target) values('${other}',250,2000)`,
    ),
  );
  const [{ slug }] = await sql("select slug from profiles");
  assert.deepEqual(await sql(`select * from progress('${slug}')`), []);
  await db.exec(
    "update profiles set shared=true,wake='00:00',sleep='24:00';set role anon",
  );
  assert.deepEqual(await sql(`select * from progress('${slug}')`), [
    { total: 250, goal: 2000 },
  ]);
  await assert.rejects(sql("select * from profiles"));
});
test("dispatch only eligible users, once per interval across devices", async () => {
  await db.exec(`set role authenticated;
 select register_device('{"endpoint":"https://fcm.googleapis.com/1"}');
 select register_device('{"endpoint":"https://fcm.googleapis.com/2"}');
 reset role;
 update profiles set wake='00:00',sleep='24:00';
 insert into push_subscriptions values('x','${other}','{}');
 set role service_role`);
  assert.equal((await sql("select * from claim_reminders()")).length, 2);
  assert.equal((await sql("select * from claim_reminders()")).length, 0);
  await db.exec("update profiles set last_sent=null,goal=250");
  assert.equal((await sql("select * from claim_reminders()")).length, 0);
});
test("custom cup sizes and intake log bounds are enforced", async () => {
  await db.exec("set role authenticated");
  const [updated] = await sql("update profiles set cup=750 returning cup");
  assert.equal(updated.cup, 750);
  await db.exec(
    `insert into intake_logs(user_id,ml,target) values('${uid}',750,2250)`,
  );
  await assert.rejects(
    sql(`insert into intake_logs(user_id,ml,target) values('${uid}',0,2250)`),
  );
  await assert.rejects(
    sql(
      `insert into intake_logs(user_id,ml,target) values('${uid}',5001,2250)`,
    ),
  );
  await db.exec("reset role");
});
