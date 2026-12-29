import { useHealthStore } from "../state/health";

/** Fine, or look at the laptop. The words only appear when there is something to do. */
export function HealthLight() {
  const { level, why } = useHealthStore((s) => s.health);
  if (level === "off") return null;
  return (
    <div className={`health ${level}`} role="status" aria-label={why || "Everything is working"}>
      {why && <span>{why}</span>}
      <i aria-hidden />
    </div>
  );
}
