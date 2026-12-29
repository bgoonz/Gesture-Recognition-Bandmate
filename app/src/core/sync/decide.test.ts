import { expect, it } from "vitest";
import { decide, type Step } from "./decide";

const agreed = { version: "v1", print: "p1" };
it.each<[string, Parameters<typeof decide>[0], Step]>([
  ["the same in both places", { here: "p1", agreed, there: "v1", deleted: false }, "nothing"],
  ["new here", { here: "p1", deleted: false }, "send"],
  ["changed here", { here: "p2", agreed, there: "v1", deleted: false }, "send"],
  ["new there", { there: "v1", deleted: false }, "get"],
  ["changed there", { here: "p1", agreed, there: "v2", deleted: false }, "get"],
  ["changed in both", { here: "p2", agreed, there: "v2", deleted: false }, "both"],
  ["in both, on the first visit", { here: "p1", there: "v1", deleted: false }, "both"],
  ["deleted here", { agreed, there: "v1", deleted: true }, "remove there"],
  ["deleted here, changed there", { agreed, there: "v2", deleted: true }, "get"],
  ["lost here, not deleted", { agreed, there: "v1", deleted: false }, "get"],
  ["deleted there", { here: "p1", agreed, deleted: false }, "remove here"],
  ["deleted there, changed here", { here: "p2", agreed, deleted: false }, "send"],
  ["deleted in both", { agreed, deleted: true }, "forget"],
])("%s", (_, item, step) => expect(decide(item)).toBe(step));
