//! Which notes the instrument at the other end is holding, going by what it was sent.

const NOTE_OFF: u8 = 0x80;
const NOTE_ON: u8 = 0x90;
const CONTROL_CHANGE: u8 = 0xb0;
const ALL_NOTES_OFF: u8 = 123;

/// One bit per note, for each of the 16 channels.
#[derive(Default)]
pub struct Notes([u128; 16]);

impl Notes {
    pub fn sent(&mut self, bytes: &[u8]) {
        let &[status, data1, ref rest @ ..] = bytes else { return };
        let held = &mut self.0[usize::from(status & 0x0f)];
        let note = 1u128 << (data1 & 0x7f);
        match status & 0xf0 {
            NOTE_ON if rest.first().is_some_and(|&velocity| velocity > 0) => *held |= note,
            NOTE_ON | NOTE_OFF => *held &= !note,
            CONTROL_CHANGE if data1 == ALL_NOTES_OFF => *held = 0,
            _ => {}
        }
    }

    pub fn any(&self) -> bool {
        self.0.iter().any(|&held| held != 0)
    }

    /// What to send to silence everything: a Note Off for each held note, because not every
    /// instrument obeys All Notes Off, then All Notes Off on every channel for the rest.
    pub fn silence(&self) -> Vec<[u8; 3]> {
        let offs = (0u8..16).flat_map(|channel| {
            let held = self.0[usize::from(channel)];
            (0u8..128).filter(move |note| held >> note & 1 == 1).map(move |note| [NOTE_OFF | channel, note, 0])
        });
        offs.chain((0u8..16).map(|channel| [CONTROL_CHANGE | channel, ALL_NOTES_OFF, 0])).collect()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn held(notes: &Notes) -> Vec<[u8; 3]> {
        notes.silence().into_iter().filter(|m| m[0] & 0xf0 == NOTE_OFF).collect()
    }

    #[test]
    fn follows_notes_on_and_off() {
        let mut n = Notes::default();
        n.sent(&[0x90, 60, 90]);
        n.sent(&[0x99, 127, 90]);
        n.sent(&[0x91, 0, 90]);
        assert_eq!(held(&n), [[0x80, 60, 0], [0x81, 0, 0], [0x89, 127, 0]]);
        n.sent(&[0x80, 60, 0]);
        n.sent(&[0x91, 0, 0]); // velocity 0 is a note off
        n.sent(&[0xb9, 123, 0]);
        assert!(!n.any());
        assert_eq!(n.silence().len(), 16);
    }

    #[test]
    fn ignores_everything_else() {
        let mut n = Notes::default();
        for m in [&[][..], &[0xf8], &[0xbf, 20, 64], &[0xe0, 60, 90], &[0x90, 60]] {
            n.sent(m);
        }
        assert!(!n.any());
    }
}
