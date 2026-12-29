import { afterAll, beforeAll, expect, it } from "vitest";
import { errorOf, startServer } from "./server";

let s: Awaited<ReturnType<typeof startServer>>;
beforeAll(async () => void (s = await startServer({ vars: { AI_PER_MINUTE: "3", AI_PER_DAY: "5" } })));
afterAll(() => s.close());

type Me = Awaited<ReturnType<typeof s.signIn>>;
const ask = (me: Me) => me.as("/ai", { method: "POST", body: JSON.stringify({ model: "anthropic/claude-haiku-5.5", messages: [], tools: [] }) });
/** As if the last requests were made a while ago. */
const minutePasses = async (id: string) => (await s.harness.getWorker().getDurableObjectStorage("ACCOUNTS", { name: id })).exec("UPDATE usage SET period = 'minute 0' WHERE period LIKE 'minute %'");

it("limits each person by the minute and by the day, wherever they are signed in", async () => {
  const [me, elsewhere, partner] = [await s.signIn(), await s.signIn(), await s.signIn("demo-partner")];
  expect((await Promise.all([ask(me), ask(elsewhere), ask(me)])).map((r) => r.status)).toEqual([200, 200, 200]);
  expect(await errorOf(await ask(me))).toEqual({ status: 429, error: "slow-down" });
  expect((await ask(partner)).status).toBe(200);

  await minutePasses("1001");
  expect((await ask(me)).status).toBe(200);
  expect((await ask(me)).status).toBe(200);
  expect(await errorOf(await ask(me))).toEqual({ status: 429, error: "daily-limit" });
  expect(s.standIns.asked).toHaveLength(6);
  expect((await me.as("/items")).status).toBe(200); // saving goes on
});
