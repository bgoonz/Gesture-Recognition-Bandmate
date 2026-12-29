/** Hand the player a file. */
export function download(name: string, text: string, type = "application/json") {
  const a = Object.assign(document.createElement("a"), { href: URL.createObjectURL(new Blob([text], { type })), download: name });
  a.click();
  URL.revokeObjectURL(a.href);
}

/** "2026-12-29-1830", for file names. */
export const fileStamp = (at = Date.now()) => {
  const two = (n: number) => String(n).padStart(2, "0");
  const d = new Date(at);
  return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}-${two(d.getHours())}${two(d.getMinutes())}`;
};
