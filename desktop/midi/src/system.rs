//! The computer's MIDI ports.

use crate::player::Output;
use midir::{Ignore, MidiInput, MidiInputConnection, MidiOutput, MidiOutputConnection};
use serde::Serialize;
#[cfg(unix)]
use std::sync::{Arc, Mutex, PoisonError};

#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct Port {
    pub id: String,
    pub name: String,
}

#[derive(Clone, Debug, Default, PartialEq, Serialize)]
pub struct Ports {
    pub inputs: Vec<Port>,
    pub outputs: Vec<Port>,
}

pub type Listener = Box<dyn FnMut(&[u8]) + Send>;
/// Listening stops when this is dropped.
pub type Listening = Box<dyn Send>;

pub trait System: Send {
    fn ports(&self) -> Result<Ports, String>;
    fn open_output(&self, id: &str) -> Result<Box<dyn Output>, String>;
    fn listen(&self, id: &str, listener: Listener) -> Result<Listening, String>;
}

const CLIENT: &str = "Bandmate";

impl Output for MidiOutputConnection {
    fn send(&mut self, bytes: &[u8]) -> Result<(), String> {
        MidiOutputConnection::send(self, bytes).map_err(text)
    }
}

/// The real ports, and on a Mac two of the app's own if the IAC ones were not set up by hand.
pub struct Midir {
    #[cfg(unix)]
    own: Option<own::OwnPorts>,
}

impl Midir {
    /// On a Mac this has to be called on the main thread: CoreMIDI tells the thread that first
    /// used it, and only that one, about ports that come and go.
    pub fn new() -> Self {
        #[cfg(unix)]
        {
            let mut midir = Self { own: None };
            let set_up = |ports: &Ports| ports.outputs.iter().any(|p| p.name.to_lowercase().contains("bandmate"));
            if midir.ports().is_ok_and(|ports| !set_up(&ports)) {
                midir.own = own::OwnPorts::open().ok();
            }
            midir
        }
        #[cfg(not(unix))]
        Self {}
    }
}

impl Default for Midir {
    fn default() -> Self {
        Self::new()
    }
}

impl System for Midir {
    fn ports(&self) -> Result<Ports, String> {
        let input = input()?;
        let output = output()?;
        #[allow(unused_mut)]
        let mut ports = Ports {
            // A port can vanish between being listed and being asked for its name: leave it out.
            inputs: input.ports().iter().filter_map(|p| Some(Port { id: p.id(), name: input.port_name(p).ok()? })).collect(),
            outputs: output.ports().iter().filter_map(|p| Some(Port { id: p.id(), name: output.port_name(p).ok()? })).collect(),
        };
        #[cfg(unix)]
        if self.own.is_some() {
            own::add_to(&mut ports);
        }
        Ok(ports)
    }

    fn open_output(&self, id: &str) -> Result<Box<dyn Output>, String> {
        #[cfg(unix)]
        if let (own::OUT_ID, Some(own)) = (id, &self.own) {
            return Ok(own.output());
        }
        let output = output()?;
        let port = output.find_port_by_id(id).ok_or("that MIDI output is gone")?;
        Ok(Box::new(output.connect(&port, CLIENT).map_err(text)?))
    }

    fn listen(&self, id: &str, mut listener: Listener) -> Result<Listening, String> {
        #[cfg(unix)]
        if let (own::CLOCK_ID, Some(own)) = (id, &self.own) {
            return Ok(own.listen(listener));
        }
        let input = input()?;
        let port = input.find_port_by_id(id).ok_or("that MIDI input is gone")?;
        let connection: MidiInputConnection<()> = input.connect(&port, CLIENT, move |_, bytes, ()| listener(bytes), ()).map_err(text)?;
        Ok(Box::new(connection))
    }
}

fn input() -> Result<MidiInput, String> {
    let mut input = MidiInput::new(CLIENT).map_err(text)?;
    input.ignore(Ignore::Sysex | Ignore::ActiveSense); // never the clock
    Ok(input)
}

fn output() -> Result<MidiOutput, String> {
    MidiOutput::new(CLIENT).map_err(text)
}

fn text(e: impl std::fmt::Display) -> String {
    e.to_string()
}

/// Ports that exist only while the app runs, so that nobody has to set up the IAC Driver.
/// Windows has nothing like them.
#[cfg(unix)]
mod own {
    use super::*;
    use midir::os::unix::{VirtualInput, VirtualOutput};

    // The names docs/integrations/logic-integration.md gives the IAC buses.
    const OUT_NAME: &str = "Bandmate";
    const CLOCK_NAME: &str = "Bandmate Clock";
    pub const OUT_ID: &str = "own:bandmate";
    pub const CLOCK_ID: &str = "own:bandmate-clock";

    type Shared<T> = Arc<Mutex<T>>;

    pub struct OwnPorts {
        out: Shared<MidiOutputConnection>,
        listener: Shared<Option<Listener>>,
        _clock: Mutex<MidiInputConnection<()>>,
    }

    struct OwnOutput(Shared<MidiOutputConnection>);
    impl Output for OwnOutput {
        fn send(&mut self, bytes: &[u8]) -> Result<(), String> {
            self.0.lock().unwrap_or_else(PoisonError::into_inner).send(bytes).map_err(text)
        }
    }

    struct OwnListening(Shared<Option<Listener>>);
    impl Drop for OwnListening {
        fn drop(&mut self) {
            *self.0.lock().unwrap_or_else(PoisonError::into_inner) = None;
        }
    }

    impl OwnPorts {
        pub fn open() -> Result<Self, String> {
            let listener: Shared<Option<Listener>> = Arc::default();
            let heard = listener.clone();
            let clock = input()?.create_virtual(
                CLOCK_NAME,
                move |_, bytes, ()| {
                    if let Some(listener) = &mut *heard.lock().unwrap_or_else(PoisonError::into_inner) {
                        listener(bytes);
                    }
                },
                (),
            );
            let out = output()?.create_virtual(OUT_NAME).map_err(text)?;
            Ok(Self { out: Arc::new(Mutex::new(out)), listener, _clock: Mutex::new(clock.map_err(text)?) })
        }

        pub fn output(&self) -> Box<dyn Output> {
            Box::new(OwnOutput(self.out.clone()))
        }

        /// One listener at a time, and the one before must have been dropped already.
        pub fn listen(&self, listener: Listener) -> Listening {
            *self.listener.lock().unwrap_or_else(PoisonError::into_inner) = Some(listener);
            Box::new(OwnListening(self.listener.clone()))
        }
    }

    /// The system lists them only from the other side: our output among the inputs, and the
    /// other way around. Swap them, so that both are where the app looks for them.
    pub fn add_to(ports: &mut Ports) {
        ports.inputs.retain(|p| !p.name.ends_with(OUT_NAME));
        ports.outputs.retain(|p| !p.name.ends_with(CLOCK_NAME));
        ports.inputs.push(Port { id: CLOCK_ID.into(), name: CLOCK_NAME.into() });
        ports.outputs.push(Port { id: OUT_ID.into(), name: OUT_NAME.into() });
    }
}
