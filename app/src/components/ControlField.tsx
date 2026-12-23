import type { ReactNode } from "react";
import { useBandmate } from "../bandmate/context";
import { control } from "../core/controls/catalogue";
import type { Control } from "../core/controls/types";
import { useAppStore } from "../state/store";

export const Opt = ({ label, children }: { label: string; children: ReactNode }) => (
  <label className="opt">
    <span>{label}</span>
    <span>{children}</span>
  </label>
);

/** One setting, drawn from its entry in the control list. `children`: more options for its menu. */
export function ControlField({ id, children }: { id: string; children?: ReactNode }) {
  const c = control(id);
  const settings = useAppStore((s) => s.settings);
  return (
    <>
      <Opt label={c.label}><ControlInput c={c}>{children}</ControlInput></Opt>
      {c.hint && <p className="hint">{c.hint(settings)}</p>}
    </>
  );
}

function ControlInput({ c, children }: { c: Control; children?: ReactNode }) {
  const { controls } = useBandmate();
  const value = c.get({ settings: useAppStore((s) => s.settings) });

  if (c.kind === "on/off") return <input type="checkbox" checked={value as boolean} onChange={(e) => controls.set(c.id, e.target.checked)} />;
  if (c.kind === "choice") {
    return (
      <select value={value as string} onChange={(e) => controls.set(c.id, e.target.value)}>
        {c.options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
        {children}
      </select>
    );
  }

  const input = { min: c.min, max: c.max, step: c.step, value: value as number, onChange: (e: { target: { value: string } }) => controls.set(c.id, Number(e.target.value)) };
  if (!c.slider) return <><input type="number" {...input} />{c.unit}</>;
  const { low, high } = c.slider;
  return (
    <>
      {low && <><span className="hint">{low}</span>{" "}</>}
      <input type="range" {...input} aria-label={c.label} aria-valuetext={low && high ? `${value}${c.unit}, from ${low} to ${high}` : undefined} />{" "}
      {high && <><span className="hint">{high}</span>{" "}</>}
      <span className="kbd">{`${value}${c.unit}`}</span>
    </>
  );
}
