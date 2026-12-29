import { expect, it } from "vitest";
import { isBuiltIn } from "../core/signs/types";
import { talkToApp } from "./talkToApp";

const offers = (t: ReturnType<typeof talkToApp>) => t.app.suggestions().find((s) => s.startsWith("put that on"));

it("offers to put the last change on a sign that takes it, never on Stop", async () => {
  const t = talkToApp();
  await t.say("bring in the congas");
  expect(offers(t)).toBe("put that on Sign 1");
  expect(await t.say(offers(t)!)).toMatch(/Sign 1.*congas/i);
});

it("offers no sign when there are only the built-in ones", async () => {
  const t = talkToApp();
  t.app.signs.filter((s) => !isBuiltIn(s.id)).forEach((s) => t.app.deleteSign(s.id));
  await t.say("bring in the congas");
  expect(offers(t)).toBeUndefined();
});
