//! What the page can ask for. app/src/services/native/ is the other side of it.

use bandmate_midi::{Listening, Message, Midir, Player, Ports, System, Watchdog, now_ms};
use serde::Serialize;
use std::collections::HashMap;
use std::sync::{Arc, Mutex, MutexGuard, PoisonError};
use std::thread;
use std::time::Duration;
use tauri::State;
use tauri::ipc::Channel;

/// The page says it is alive every half second. A loading hand model can hold it up for a moment.
const PATIENCE: Duration = Duration::from_secs(3);
const LOOK_FOR_PORTS: Duration = Duration::from_secs(1);

#[derive(Clone, Serialize)]
#[serde(tag = "type", rename_all = "camelCase")]
pub enum Event {
    /// Ports came or went.
    Ports(Ports),
    /// Something came in on one of the ports being listened to.
    Message { port: String, bytes: Vec<u8>, at: f64 },
    /// The page didn't answer for a while, so everything it was playing was stopped.
    Silenced,
}

/// The page that is listening to us, if there is one.
#[derive(Clone, Default)]
struct Page(Arc<Mutex<Option<Channel<Event>>>>);

impl Page {
    fn tell(&self, event: Event) {
        if let Some(channel) = &*lock(&self.0) {
            let _ = channel.send(event); // it fails when the page is gone, and then nobody needs to know
        }
    }
}

struct Connections {
    system: Box<dyn System>,
    ports: Ports,
    /// The id of the port the player is connected to.
    output: Option<String>,
    /// By the id of the port.
    listening: HashMap<String, Listening>,
}

pub struct Midi {
    player: Arc<Player>,
    watchdog: Watchdog,
    page: Page,
    connections: Arc<Mutex<Connections>>,
}

impl Midi {
    /// Call it on the main thread: see `Midir::new`.
    pub fn new() -> Self {
        let player = Arc::new(Player::default());
        let page = Page::default();
        let to_page = page.clone();
        let watchdog = Watchdog::new(&player, PATIENCE, move || to_page.tell(Event::Silenced));
        let connections = Arc::new(Mutex::new(Connections { system: system(), ports: Ports::default(), output: None, listening: HashMap::new() }));
        watch_ports(connections.clone(), player.clone(), page.clone());
        Self { player, watchdog, page, connections }
    }

    pub fn silence(&self) {
        self.player.silence();
    }

    pub fn try_silence(&self) {
        self.player.try_silence();
    }
}

fn system() -> Box<dyn System> {
    #[cfg(feature = "fake-midi")]
    if let Some(log) = std::env::var_os("BANDMATE_FAKE_MIDI") {
        let bpm = std::env::var("BANDMATE_FAKE_BPM").ok().and_then(|bpm| bpm.parse().ok());
        return Box::new(bandmate_midi::fake::Fake { log: log.into(), bpm });
    }
    Box::new(Midir::new())
}

fn lock<T>(mutex: &Mutex<T>) -> MutexGuard<'_, T> {
    mutex.lock().unwrap_or_else(PoisonError::into_inner)
}

/// Not every system says when a port comes or goes, so look.
fn watch_ports(connections: Arc<Mutex<Connections>>, player: Arc<Player>, page: Page) {
    thread::spawn(move || {
        loop {
            thread::sleep(LOOK_FOR_PORTS);
            let mut c = lock(&connections);
            let Ok(ports) = c.system.ports() else { continue };
            if ports == c.ports {
                continue;
            }
            if c.output.as_ref().is_some_and(|id| ports.outputs.iter().all(|p| p.id != *id)) {
                c.output = None; // so that it is opened anew if it comes back
                player.set_output(None);
            }
            c.ports = ports.clone();
            drop(c);
            page.tell(Event::Ports(ports));
        }
    });
}

/// A page has started. Returns the ports; `events` tells it about everything after that.
#[tauri::command(async)]
pub fn midi_connect(midi: State<'_, Arc<Midi>>, events: Channel<Event>) -> Result<Ports, String> {
    midi.silence();
    let mut c = lock(&midi.connections);
    c.listening.clear();
    c.ports = c.system.ports()?;
    *lock(&midi.page.0) = Some(events);
    midi.watchdog.alive();
    Ok(c.ports.clone())
}

/// Pass on what comes in at these ports, and at no others. One that can't be opened doesn't keep
/// the rest from being heard.
#[tauri::command(async)]
pub fn midi_listen(midi: State<'_, Arc<Midi>>, ports: Vec<String>) -> Result<(), String> {
    let mut c = lock(&midi.connections);
    c.listening.retain(|id, _| ports.contains(id));
    let mut failed = Vec::new();
    for port in ports {
        if c.listening.contains_key(&port) {
            continue;
        }
        let (page, id) = (midi.page.clone(), port.clone());
        let listener = Box::new(move |bytes: &[u8]| page.tell(Event::Message { port: id.clone(), bytes: bytes.to_vec(), at: now_ms() }));
        match c.system.listen(&port, listener) {
            Ok(listening) => drop(c.listening.insert(port, listening)),
            Err(e) => failed.push(e),
        }
    }
    if failed.is_empty() { Ok(()) } else { Err(failed.join(", ")) }
}

/// Play these on this port, each at its own time. Changing ports silences the one before.
#[tauri::command(async)]
pub fn midi_play(midi: State<'_, Arc<Midi>>, port: String, messages: Vec<Message>) -> Result<(), String> {
    let mut c = lock(&midi.connections);
    if c.output.as_ref() != Some(&port) {
        c.output = None;
        midi.player.set_output(None);
        midi.player.set_output(Some(c.system.open_output(&port)?));
        c.output = Some(port);
    }
    drop(c);
    midi.player.play(messages)
}

/// The page is still there. Returns the time here, so that it can work out the difference with its own.
#[tauri::command(async)]
pub fn midi_alive(midi: State<'_, Arc<Midi>>) -> f64 {
    midi.watchdog.alive();
    now_ms()
}
