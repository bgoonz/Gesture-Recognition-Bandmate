import { useState } from "react";
import { useBandmate } from "../bandmate/context";
import { REST_ID, sampleCount } from "../core/signs/types";
import { useAppStore } from "../state/store";

/** Named, reusable hand-sign languages. One is Main: the app always opens with it. */
export function VocabularySettings() {
  const bandmate = useBandmate();
  const library = useAppStore((s) => s.library);
  const activeId = useAppStore((s) => s.activeId);
  const [renaming, setRenaming] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [newName, setNewName] = useState("");

  const create = (copy: boolean) => {
    const current = library.vocabularies.find((v) => v.id === activeId);
    bandmate.createVocabulary(newName.trim() || (copy ? `${current?.name ?? "Main"} copy` : "New vocabulary"), copy);
    setNewName("");
  };

  return (
    <>
      <div className="vocabs">
        {library.vocabularies.map((v) => {
          const signs = v.signs.filter((s) => s.id !== REST_ID);
          const recorded = signs.filter((s) => sampleCount(s) > 0).length;
          const isMain = v.id === library.mainId;
          const inUse = v.id === activeId;
          return (
            <div key={v.id} className={`vocab${inUse ? " active" : ""}`}>
              <div className="vrow">
                {renaming === v.id ? (
                  <form
                    className="rename"
                    onSubmit={(e) => {
                      e.preventDefault();
                      bandmate.renameVocabulary(v.id, draft);
                      setRenaming(null);
                    }}
                  >
                    <input autoFocus value={draft} onChange={(e) => setDraft(e.target.value)} aria-label="Vocabulary name" />
                    <button className="small">Save</button>
                    <button type="button" className="small" onClick={() => setRenaming(null)}>Cancel</button>
                  </form>
                ) : (
                  <b className="vname">{v.name}</b>
                )}
                {isMain && <span className="tag main" title="The app opens with this vocabulary">★ Main</span>}
                {inUse && <span className="tag">in use</span>}
              </div>
              <div className="kbd">{signs.length} sign{signs.length === 1 ? "" : "s"}{signs.length ? `, ${recorded} recorded` : ""}</div>
              <div className="vactions">
                {!inUse && <button className="small" onClick={() => bandmate.useVocabulary(v.id)}>Use</button>}
                {!isMain && <button className="small" onClick={() => bandmate.setMainVocabulary(v.id)}>Make Main</button>}
                <button className="small" onClick={() => { setRenaming(v.id); setDraft(v.name); }}>Rename</button>
                {!isMain && (
                  <button className="small danger" onClick={() => confirm(`Delete the vocabulary "${v.name}" and all its signs?`) && bandmate.deleteVocabulary(v.id)}>Delete</button>
                )}
              </div>
            </div>
          );
        })}
      </div>
      <div className="opt">
        <input type="text" placeholder="New vocabulary name" value={newName} onChange={(e) => setNewName(e.target.value)} aria-label="New vocabulary name" style={{ flex: 1 }} />
        <span>
          <button className="small" onClick={() => create(false)} title="Start with no signs">+ New</button>{" "}
          <button className="small" onClick={() => create(true)} title="Start as a copy of the vocabulary in use">Copy current</button>
        </span>
      </div>
      <p className="hint">
        A vocabulary is your hand-sign language. The app always opens with the <b>★ Main</b> one; switch to another here or in Train. To delete the Main one, make another one Main first. Clear all and the 🗑 buttons are in Train.
      </p>
    </>
  );
}
