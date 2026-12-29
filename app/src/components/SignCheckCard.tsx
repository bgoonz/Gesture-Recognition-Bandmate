import { useBandmate } from "../bandmate/context";
import { verdictTitle, type Verdict } from "../core/signs/shapeCheck";
import { ONE_HAND, REST_ID, type Sign } from "../core/signs/types";
import { useActiveVocabulary, useAppStore } from "../state/store";
import { HandSkeleton } from "./HandSkeleton";

/** The sign to match, drawn from its own recording (held, one-handed shapes only). */
export function TaughtShape({ sign, variantId, size }: { sign: Sign; variantId: string; size: number }) {
  const samples = sign.variants.find((v) => v.id === variantId)?.samples ?? [];
  const shape = samples[Math.floor(samples.length / 2)];
  return shape?.length === ONE_HAND ? <HandSkeleton feature={shape} size={size} /> : null;
}

export const VerdictWord = ({ verdict }: { verdict: Verdict }) => <b className={`verdict ${verdict.word.toLowerCase()}`}>{verdictTitle(verdict)}</b>;

/** After a recording, on the video: "Now show it to me", then whether the sign is any good. */
export function SignCheckCard() {
  const bandmate = useBandmate();
  const check = useAppStore((s) => s.signCheck);
  const vocab = useActiveVocabulary();
  const sign = vocab.signs.find((s) => s.id === check?.signId);
  if (!check || !sign) return null;
  const { stage, verdict, variantId } = check;
  const isRest = sign.id === REST_ID;
  const looking = stage === "drop" || stage === "show";
  const title = { drop: "Drop your hand", show: "Now show it to me", heard: isRest ? "Got it" : `That's ${bandmate.training.soundOf(sign.intent)}`, missed: "I didn't recognize it" }[stage];
  return (
    <div className={`sign-check ${stage}`} role="status">
      <div className="step">{sign.name}</div>
      <div className="title">{title}</div>
      {stage === "missed" && (
        <div className="match">
          <TaughtShape sign={sign} variantId={variantId} size={110} />
          <span>This is the shape you taught. You can keep trying.</span>
        </div>
      )}
      {!looking && (
        <>
          <VerdictWord verdict={verdict} />
          <div className="sub">{verdict.advice[0]}</div>
        </>
      )}
      <div className="row">
        {!looking && !isRest && (
          <>
            {verdict.word === "Clashes" && <button onClick={() => bandmate.startRecording(sign.id, variantId, { replace: true })}>Use another shape</button>}
            {verdict.word === "Weak" && <button onClick={() => bandmate.startRecording(sign.id, variantId)}>Record more</button>}
            <button className="primary" onClick={() => bandmate.training.teachNext()}>Teach another sign</button>
          </>
        )}
        <button onClick={() => bandmate.training.closeCheck()}>{looking ? "Skip this" : "Done"}</button>
      </div>
    </div>
  );
}
