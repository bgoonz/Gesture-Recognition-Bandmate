// "Are you sure?" In the installed app on a Mac, the window's own confirm() answers no without
// asking, so there the system's dialog is used.
import { installed } from "./platform";

export async function askFirst(question: string): Promise<boolean> {
  if (!installed) return confirm(question);
  const { ask } = await import("@tauri-apps/plugin-dialog");
  return ask(question, { title: "Bandmate", kind: "warning" });
}
