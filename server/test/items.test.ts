import { randomBytes } from "node:crypto";
import { afterAll, beforeAll, expect, it } from "vitest";
import { errorOf, startServer } from "./server";

let s: Awaited<ReturnType<typeof startServer>>;
beforeAll(async () => void (s = await startServer()));
afterAll(() => s.close());

type Me = Awaited<ReturnType<typeof s.signIn>>;
const put = (me: Me, key: string, body: BodyInit, seen?: string) => me.as(`/items/${encodeURIComponent(key)}`, { method: "PUT", body, headers: seen ? { "If-Match": seen } : { "If-None-Match": "*" } });
const saved = async (r: Response) => ((await r.json()) as { version: string }).version;
const items = async (me: Me) => ((await (await me.as("/items")).json()) as { items: { key: string; version: string }[] }).items;

it("keeps what is saved, byte for byte, for the next computer", async () => {
  const [here, there] = [await s.signIn(), await s.signIn()];
  const body = randomBytes(5000);
  const version = await saved(await put(here, "set:voc 1/é", body));
  expect(await items(there)).toEqual([{ key: "set:voc 1/é", version }]);
  const r = await there.as(`/items/${encodeURIComponent("set:voc 1/é")}`);
  expect(r.headers.get("ETag")).toBe(version);
  expect(Buffer.from(await r.arrayBuffer()).equals(body)).toBe(true);
});

it("never overwrites something the app hasn't seen", async () => {
  const me = await s.signIn();
  const first = await saved(await put(me, "a", "1"));
  expect(await errorOf(await put(me, "a", "2"))).toEqual({ status: 412, error: "changed" });
  const second = await saved(await put(me, "a", "2", first));
  expect((await put(me, "a", "3", first)).status).toBe(412);
  expect((await me.as("/items/a", { method: "DELETE", headers: { "If-Match": first } })).status).toBe(412);
  expect((await me.as("/items/a", { method: "PUT", body: "4" })).status).toBe(428); // it has to say
  expect((await me.as("/items/a", { method: "DELETE", headers: { "If-Match": second } })).status).toBe(204);
  expect(await errorOf(await me.as("/items/a"))).toEqual({ status: 404, error: "missing" });
});

it("keeps people apart", async () => {
  const [me, partner] = [await s.signIn(), await s.signIn("demo-partner")];
  await put(me, "mine", "1");
  expect(await items(partner)).toEqual([]);
  expect((await partner.as("/items/mine")).status).toBe(404);
});

it("takes a big sign set, but not one that is too big", async () => {
  const me = await s.signIn("demo-partner");
  expect((await put(me, "big", randomBytes(6_000_000))).status).toBe(200);
  expect((await (await me.as("/items/big")).arrayBuffer()).byteLength).toBe(6_000_000);
  expect(await errorOf(await put(me, "bigger", randomBytes(6_000_001)))).toEqual({ status: 413, error: "too-big" });
});
