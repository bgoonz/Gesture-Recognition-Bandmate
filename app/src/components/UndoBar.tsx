import { useBandmate } from "../bandmate/context";
import { useAppStore } from "../state/store";

/** What was just removed, with Undo. It stays until it is dismissed, so there is no race against a timer. */
export function UndoBar() {
  const bandmate = useBandmate();
  const last = useAppStore((s) => s.removals[s.removals.length - 1]);
  if (!last) return null;
  return (
    <div className="undo-bar" role="status">
      <span>{last.text}</span>
      {last.undo && <button className="primary" onClick={() => bandmate.undoRemoval(last.id)}>Undo</button>}
      <button className="small" aria-label="Dismiss" onClick={() => bandmate.dismissRemoval(last.id)}>✕</button>
    </div>
  );
}
