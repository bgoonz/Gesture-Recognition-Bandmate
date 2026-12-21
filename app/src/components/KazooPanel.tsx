import { useEffect, useRef, useState } from "react";
import { useBandmate } from "../bandmate/context";
import { useAppStore } from "../state/store";

export function KazooPanel() {
  const bandmate = useBandmate();
  const chat = useAppStore((s) => s.chat);
  const [text, setText] = useState("");
  const msgs = useRef<HTMLDivElement>(null);
  useEffect(() => {
    msgs.current?.scrollTo({ top: 1e9 });
  }, [chat]);

  return (
    <div className="card chat">
      <h2 style={{ margin: 0 }}>Kazoo, the AI bandmate</h2>
      <div className="msgs" ref={msgs}>
        <div className="m">
          Tell me what to play or what to change, e.g. "bring in the congas", "go to the four chord", "make tilt control space", "shorter hold time". Press 🎤 Talk (or V) to say it.
        </div>
        {chat.map((m) => <div key={m.id} className={`m ${m.kind}`}>{m.text}</div>)}
      </div>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (!text.trim()) return;
          bandmate.ask(text.trim());
          setText("");
        }}
      >
        <input type="text" value={text} onChange={(e) => setText(e.target.value)} placeholder="Type a command or a settings change…" autoComplete="off" aria-label="Command for Kazoo" />
        <button>Send</button>
      </form>
    </div>
  );
}
