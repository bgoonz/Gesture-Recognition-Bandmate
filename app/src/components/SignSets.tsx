import { useState } from "react";
import { useBandmate } from "../bandmate/context";
import { isBuiltIn, sampleCount } from "../core/signs/types";
import type { Vocabulary } from "../core/vocab/vocabulary";
import { askFirst } from "../services/askFirst";
import { useActiveVocabulary, useAppStore } from "../state/store";

/** Sign sets (vocabularies), at the top of Train: a picker once there are two, and small links to add and manage them. */
export function SignSets() {
  const bandmate = useBandmate();
  const library = useAppStore((s) => s.library);
  const active = useActiveVocabulary();
  const [open, setOpen] = useState<"new" | "manage" | null>(null);
  const toggle = (what: "new" | "manage") => setOpen(open === what ? null : what);

  return (
    <div className="sign-sets">
      <div className="row">
        {library.vocabularies.length > 1 && (
          <label>
            Sign set
            <select value={active.id} onChange={(e) => bandmate.useVocabulary(e.target.value)}>
              {library.vocabularies.map((v) => (
                <option key={v.id} value={v.id}>{v.name}{v.id === library.mainId ? " ★ Main" : ""}</option>
              ))}
            </select>
          </label>
        )}
        <span>
          <button className="link" aria-expanded={open === "new"} onClick={() => toggle("new")}>New set</button>{" "}
          <button className="link" aria-expanded={open === "manage"} onClick={() => toggle("manage")}>Manage sets</button>
        </span>
      </div>
      {open === "new" && <NewSet onDone={() => setOpen(null)} />}
      {open === "manage" && (
        <div className="vocabs">
          {library.vocabularies.map((v) => <SignSet key={v.id} set={v} isMain={v.id === library.mainId} inUse={v.id === active.id} />)}
          <p className="hint">The app opens with the <b>★ Main</b> set. To delete that one, make another one Main first.</p>
        </div>
      )}
    </div>
  );
}

function NewSet({ onDone }: { onDone: () => void }) {
  const bandmate = useBandmate();
  const current = useActiveVocabulary();
  const [name, setName] = useState("");
  const create = (copy: boolean) => {
    bandmate.createVocabulary(name.trim() || (copy ? `${current.name} copy` : "New set"), copy);
    onDone();
  };
  return (
    <form className="row" onSubmit={(e) => { e.preventDefault(); create(false); }}>
      <input autoFocus type="text" placeholder="Name, e.g. Jazz night" value={name} onChange={(e) => setName(e.target.value)} aria-label="New set name" style={{ flex: 1 }} />
      <span>
        <button className="small">Start empty</button>{" "}
        <button type="button" className="small" onClick={() => create(true)}>Copy “{current.name}”</button>{" "}
        <button type="button" className="small" onClick={onDone}>Cancel</button>
      </span>
    </form>
  );
}

function SignSet({ set, isMain, inUse }: { set: Vocabulary; isMain: boolean; inUse: boolean }) {
  const bandmate = useBandmate();
  const [draft, setDraft] = useState<string | null>(null);
  const signs = set.signs.filter((s) => !isBuiltIn(s.id));
  const recorded = signs.filter((s) => sampleCount(s) > 0).length;
  return (
    <div className={`vocab${inUse ? " active" : ""}`}>
      <div className="vrow">
        {draft !== null ? (
          <form
            className="rename"
            onSubmit={(e) => {
              e.preventDefault();
              bandmate.renameVocabulary(set.id, draft);
              setDraft(null);
            }}
          >
            <input type="text" autoFocus value={draft} onChange={(e) => setDraft(e.target.value)} aria-label="Set name" />
            <button className="small">Save</button>
            <button type="button" className="small" onClick={() => setDraft(null)}>Cancel</button>
          </form>
        ) : (
          <b className="vname">{set.name}</b>
        )}
        {isMain && <span className="tag main" title="The app opens with this set">★ Main</span>}
        {inUse && <span className="tag">in use</span>}
      </div>
      <div className="kbd">{signs.length} sign{signs.length === 1 ? "" : "s"}{signs.length ? `, ${recorded} recorded` : ""}</div>
      <div className="vactions">
        {!inUse && <button className="small" onClick={() => bandmate.useVocabulary(set.id)}>Use</button>}
        {!isMain && <button className="small" onClick={() => bandmate.setMainVocabulary(set.id)}>Make Main</button>}
        <button className="small" onClick={() => setDraft(set.name)}>Rename</button>
        {!isMain && (
          <button className="small danger" onClick={async () => (await askFirst(`Delete the set "${set.name}" and all its signs?`)) && bandmate.deleteVocabulary(set.id)}>Delete</button>
        )}
      </div>
    </div>
  );
}
