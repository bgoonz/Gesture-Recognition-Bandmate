//! The part of the desktop app that has to be on time: it holds MIDI messages until the moment
//! they are due, knows which notes are sounding, and can silence them when nobody else can.
//! No window or web page in here, so it is tested on its own.

mod notes;
mod player;
mod priority;
mod queue;
mod system;
mod time;
mod watchdog;

#[cfg(feature = "fake")]
pub mod fake;

pub use player::{Output, Player};
pub use queue::Message;
pub use system::{Listener, Listening, Midir, Port, Ports, System};
pub use time::now_ms;
pub use watchdog::Watchdog;
