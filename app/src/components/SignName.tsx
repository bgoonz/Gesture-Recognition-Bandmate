import { useBandmate } from "../bandmate/context";
import type { Sign } from "../core/signs/types";
import { NameCell, NameField } from "./NameField";

const LABEL = "Name of the sign";

export function SignNameField({ sign }: { sign: Sign }) {
  const bandmate = useBandmate();
  return <NameField name={sign.name} label={LABEL} onRename={(name) => bandmate.renameSign(sign.id, name)} />;
}

/** A sign's name in the list: click it to change it. */
export function SignNameCell({ sign }: { sign: Sign }) {
  const bandmate = useBandmate();
  return <NameCell name={sign.name} label={LABEL} onRename={(name) => bandmate.renameSign(sign.id, name)} />;
}
