import { useBandmate } from "../bandmate/context";
import { describeIntent } from "../core/intents/intents";
import { isBuiltIn, REST_ID, sampleCount, STOP_ID, type Sign } from "../core/signs/types";
import { installed } from "../services/platform";
import { useActiveVocabulary, useAppStore } from "../state/store";
import { SignEditor } from "./SignEditor";
import { FileReminder, SignFiles } from "./SignFiles";
import { SignNameCell } from "./SignName";
import { SignSets } from "./SignSets";
import { SuggestedSigns } from "./SuggestedSigns";
import { UndoBar } from "./UndoBar";

export function TrainPanel() {
  const bandmate = useBandmate();
  const vocab = useActiveVocabulary();
  const selectedId = useAppStore((s) => s.selectedSignId);
  const candidate = useAppStore((s) => s.hud.candidate);
  const hasInstrument = useAppStore((s) => s.settings.instrument !== "none");
  const selected = vocab.signs.find((s) => s.id === selectedId) ?? null;

  return (
    <div className="card">
      <div className="row">
        <h2 style={{ margin: 0 }}>Train: teach hand signs</h2>
      </div>
      <SignSets />
      <ol className="steps">
        <li><b>{vocab.signs[0].name}</b> (first row): record 30 seconds of {hasInstrument ? "normal playing and resting" : "moving your hands normally"}, so those hand shapes never trigger anything.</li>
        <li><b>{vocab.signs[1].name}</b> (second row): pick a hand shape for "stop". It pauses everything that's playing; make it again to carry on.</li>
        <li><b>+ New sign</b>: name it, choose what it plays, press <b>Record</b> and follow the prompts on the video. Click a name in the list to change it. A sign can hold still or move (a flick, a circle, opening your hand): just do it, and the app works out which.</li>
        <li><b>+ Add modifier</b>: a move that starts from a sign and changes what it does, such as making a chord minor, or bringing the band back in four bars after a stop.</li>
      </ol>
      <FileReminder />
      <div className="row">
        <button className="primary" onClick={() => bandmate.newSign()}>+ New sign</button>
      </div>
      <SuggestedSigns />
      <table>
        <thead><tr><th>Sign</th><th>Plays</th><th>Recorded</th></tr></thead>
        <tbody id="signList">
          {vocab.signs.map((s) => {
            const cls = [s.id === selectedId && "sel", s.id === REST_ID && "rest", s.id === candidate && s.id !== selectedId && "cand"].filter(Boolean).join(" ");
            return (
              <tr key={s.id} data-id={s.id} className={cls} onClick={() => bandmate.selectSign(s.id)}>
                <td><SignNameCell sign={s} /></td>
                <td>{s.id === REST_ID ? "never triggers" : s.id === STOP_ID ? "pauses everything" : describeIntent(s.intent)}</td>
                <td className="kbd"><Recorded sign={s} /></td>
              </tr>
            );
          })}
        </tbody>
      </table>
      {selected && <SignEditor key={selected.id} sign={selected} />}
      <SignFiles />
      <p className="status">Signs save in this {installed ? "app" : "browser"} automatically. While training, the label on the video shows what it recognizes, so you can test a sign before playing.</p>
      <UndoBar />
    </div>
  );
}

function Recorded({ sign }: { sign: Sign }) {
  if (!sampleCount(sign)) return <span style={{ color: `var(--${isBuiltIn(sign.id) ? "warn" : "bad"})` }}>not taught yet</span>;
  if (sign.id === REST_ID) return "✓";
  const ways = sign.variants.filter((v) => v.samples.length || v.takes?.length).length;
  const modifiers = sign.modifiers?.length ?? 0;
  return ["✓", ways > 1 && `${ways} ways`, modifiers && `${modifiers} modifier${modifiers === 1 ? "" : "s"}`].filter(Boolean).join(" · ");
}
