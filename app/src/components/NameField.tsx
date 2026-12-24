import { useState } from "react";

interface Props {
  name: string;
  /** What the field is called for a screen reader. */
  label: string;
  /** Throws, with the reason, when it can't be called that. */
  onRename: (name: string) => void;
}

/** Edits a name: Enter or leaving the field keeps it, Esc doesn't. */
export function NameField({ name, label, onRename, autoFocus, onDone }: Props & { autoFocus?: boolean; onDone?: () => void }) {
  const [draft, setDraft] = useState<string | null>(null);
  const [problem, setProblem] = useState("");

  const close = () => {
    setDraft(null);
    setProblem("");
    onDone?.();
  };
  const commit = () => {
    try {
      if (draft?.trim() && draft.trim() !== name) onRename(draft);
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
        aria-label={label}
        maxLength={40}
        autoFocus={autoFocus}
        value={draft ?? name}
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

/** A name in a list: click it to change it. */
export function NameCell(props: Props) {
  const [editing, setEditing] = useState(false);
  if (editing) return <NameField {...props} autoFocus onDone={() => setEditing(false)} />;
  return <button className="sign-name" title="Click to rename" aria-label={`Rename ${props.name}`} onClick={() => setEditing(true)}>{props.name}</button>;
}
