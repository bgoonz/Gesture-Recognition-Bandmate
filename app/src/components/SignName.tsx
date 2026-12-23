import { useState } from "react";
import { useBandmate } from "../bandmate/context";
import type { Sign } from "../core/signs/types";

/** Edits a sign's name: Enter or leaving the field keeps it, Esc doesn't. */
export function SignNameField({ sign, autoFocus, onDone }: { sign: Sign; autoFocus?: boolean; onDone?: () => void }) {
  const bandmate = useBandmate();
  const [draft, setDraft] = useState<string | null>(null);
  const [problem, setProblem] = useState("");

  const close = () => {
    setDraft(null);
    setProblem("");
    onDone?.();
  };
  const commit = () => {
    try {
      if (draft?.trim() && draft.trim() !== sign.name) bandmate.renameSign(sign.id, draft);
      close();
    } catch (e) {
      const { message } = e as Error;
      setProblem(`${message.charAt(0).toUpperCase()}${message.slice(1)}.`);
    }
  };

  return (
    <span className="sign-name-field">
      <input
        type="text"
        aria-label="Name of the sign"
        maxLength={40}
        autoFocus={autoFocus}
        value={draft ?? sign.name}
        onFocus={(e) => autoFocus && e.target.select()}
        onChange={(e) => {
          setDraft(e.target.value);
          setProblem("");
        }}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === "Enter") commit();
          if (e.key === "Escape") close(); // and stops the music, as it does everywhere
        }}
      />
      {problem && <span className="hint warn" role="alert">{problem}</span>}
    </span>
  );
}

/** A sign's name in the list: click it to change it. */
export function SignNameCell({ sign }: { sign: Sign }) {
  const [editing, setEditing] = useState(false);
  if (editing) return <SignNameField sign={sign} autoFocus onDone={() => setEditing(false)} />;
  return <button className="sign-name" title="Click to rename" aria-label={`Rename ${sign.name}`} onClick={() => setEditing(true)}>{sign.name}</button>;
}
