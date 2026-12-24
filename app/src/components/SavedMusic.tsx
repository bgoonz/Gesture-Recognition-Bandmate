import { useBandmate } from "../bandmate/context";
import { useAppStore } from "../state/store";
import { NameCell } from "./NameField";

/** The sections of the song, and the parts Kazoo wrote that someone chose to keep. */
export function SavedMusic() {
  const bandmate = useBandmate();
  const kept = useAppStore((s) => s.keptParts);
  const sections = useAppStore((s) => s.sections);
  return (
    <>
      {sections.length > 0 && <h2 className="kept">Sections of your song</h2>}
      {sections.map((s) => (
        <Row
          key={s.id}
          name={s.name}
          label="Name of the section"
          about={s.meter}
          onPlay={() => bandmate.runIntent({ type: "PLAY_SECTION", name: s.name }, "saved section")}
          onRename={(name) => bandmate.renameSection(s.id, name)}
          onDelete={() => bandmate.forgetSection(s.id)}
        />
      ))}
      {kept.length > 0 && <h2 className="kept">Parts you kept</h2>}
      {kept.map((p) => (
        <Row
          key={p.id}
          name={p.name}
          label="Name of the part"
          about={`${p.kind} · ${p.meter}`}
          onPlay={() => bandmate.playPart(p, "kept part")}
          onRename={(name) => bandmate.renamePart(p.id, name)}
          onDelete={() => bandmate.forgetPart(p.id)}
        />
      ))}
    </>
  );
}

function Row({ name, label, about, onPlay, onRename, onDelete }: { name: string; label: string; about: string; onPlay: () => void; onRename: (name: string) => void; onDelete: () => void }) {
  return (
    <div className="opt">
      <span><NameCell name={name} label={label} onRename={onRename} /> <span className="kbd">{about}</span></span>
      <span>
        <button className="small" onClick={onPlay}>Play</button>{" "}
        <button className="small icon" aria-label={`Delete ${name}`} onClick={onDelete}>🗑</button>
      </span>
    </div>
  );
}
