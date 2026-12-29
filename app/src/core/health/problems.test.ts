import { expect, it } from "vitest";
import { withoutProblem, withProblem, type Problem } from "./problems";

const camera: Problem = { id: "camera", level: "serious", text: "Camera lost", fix: "" };

it("keeps one entry per problem, and the same list when nothing changed", () => {
  const one = withProblem([], camera);
  expect(withProblem(one, { ...camera })).toBe(one);
  expect(withProblem(one, { ...camera, text: "No camera found" }).map((p) => p.text)).toEqual(["No camera found"]);
  expect(withoutProblem(one, "logic")).toBe(one);
  expect(withoutProblem(one, "camera")).toEqual([]);
});
