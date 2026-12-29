import { useBandmate } from "../bandmate/context";
import { useAppStore } from "../state/store";

/** Signing in, and what became of the saving. Not there without a server, nor while playing. */
export function AccountSettings() {
  const { account: link } = useBandmate();
  const account = useAppStore((s) => s.account);
  const playing = useAppStore((s) => s.mode === "play" && s.phase !== "idle");
  if (!link || !account || playing) return null;
  return (
    <section aria-label="Account">
      <div className="opt">
        <span>{account.name ? <>Signed in as <b>{account.name}</b></> : "Your signs on every computer"}</span>
        {account.name ? <button onClick={() => void link.signOut()}>Sign out</button> : <button onClick={() => link.signIn()}>Sign in with GitHub</button>}
      </div>
      {account.note && <p className={`hint${account.error ? " warn" : ""}`} role="status">{account.note}</p>}
      <p className="hint">
        {account.name
          ? "Your signs, sections, kept parts and settings are saved to your account between playing. The sound setup stays with each computer."
          : "Optional. Signing in keeps your signs, sections and settings the same on every computer you use. Camera pictures are never sent, only the hand positions in your recordings."}
      </p>
    </section>
  );
}
