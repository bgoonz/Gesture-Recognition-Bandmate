import { useAppStore } from "../../state/store";

/** What is affecting the music, large, until it is fixed. */
export function ProblemBanner() {
  const problems = useAppStore((s) => s.problems);
  const serious = problems.filter((p) => p.level === "serious");
  return (
    <div className="problems" role="alert">
      {serious.map((p) => (
        <p key={p.id}>
          <b><span aria-hidden>⚠</span> {p.text}</b>
          {p.fix && <span>{p.fix}</span>}
        </p>
      ))}
    </div>
  );
}
