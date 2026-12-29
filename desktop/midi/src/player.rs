//! Sends each message when it is due, from a thread of its own that nothing in the window can hold up.

use crate::notes::Notes;
use crate::queue::{Message, Queue};
use crate::time::now_ms;
use std::sync::{Arc, Condvar, Mutex, MutexGuard, PoisonError};
use std::thread::{self, JoinHandle};
use std::time::Duration;

/// An open connection to an instrument.
pub trait Output: Send {
    fn send(&mut self, bytes: &[u8]) -> Result<(), String>;
}

/// Waiting to be woken can take several milliseconds too long (about 15 on Windows), so the last
/// stretch before a message is slept in small steps, which are accurate, and the very end is spun.
const COARSE_MS: f64 = 25.0;
const STEP_MS: f64 = 1.0;
const SPIN_MS: f64 = 0.3;

#[derive(Default)]
struct State {
    output: Option<Box<dyn Output>>,
    queue: Queue,
    notes: Notes,
    error: Option<String>,
    closing: bool,
}

impl State {
    fn send(&mut self, bytes: &[u8]) {
        let Some(output) = &mut self.output else { return };
        match output.send(bytes) {
            Ok(()) => self.notes.sent(bytes),
            Err(e) => self.error = Some(e),
        }
    }

    fn silence(&mut self) -> bool {
        let playing = self.notes.any() || !self.queue.is_empty();
        self.queue.clear();
        for message in self.notes.silence() {
            self.send(&message);
        }
        self.notes = Notes::default();
        playing
    }
}

#[derive(Default)]
struct Shared {
    state: Mutex<State>,
    changed: Condvar,
}

impl Shared {
    /// Silencing has to work whatever went wrong elsewhere, so a poisoned lock is used anyway.
    fn lock(&self) -> MutexGuard<'_, State> {
        self.state.lock().unwrap_or_else(PoisonError::into_inner)
    }
}

pub struct Player {
    shared: Arc<Shared>,
    thread: Option<JoinHandle<()>>,
}

impl Default for Player {
    fn default() -> Self {
        let shared = Arc::new(Shared::default());
        let for_thread = shared.clone();
        let thread = thread::Builder::new().name("midi-player".into()).spawn(move || run(&for_thread)).expect("the system can start a thread");
        Self { shared, thread: Some(thread) }
    }
}

impl Player {
    /// Play through this from now on, or nowhere. The one before is silenced first.
    pub fn set_output(&self, output: Option<Box<dyn Output>>) {
        let mut state = self.shared.lock();
        state.silence();
        state.output = output;
        state.error = None;
    }

    /// Returns the problem with the last send, if there was one.
    pub fn play(&self, messages: Vec<Message>) -> Result<(), String> {
        let mut state = self.shared.lock();
        if state.output.is_none() {
            return Err("no MIDI output is open".into());
        }
        let now = now_ms();
        for m in messages {
            state.queue.add(m.bytes, m.at.filter(|at| at.is_finite()).unwrap_or(now));
        }
        self.shared.changed.notify_one();
        state.error.take().map_or(Ok(()), Err)
    }

    /// Drop what is waiting and stop every note, before returning. True if anything was playing.
    pub fn silence(&self) -> bool {
        self.shared.lock().silence()
    }

    /// `silence` for a crash: the thread that crashed may hold the lock, and waiting for it would hang.
    pub fn try_silence(&self) {
        let state = match self.shared.state.try_lock() {
            Ok(state) => Some(state),
            Err(std::sync::TryLockError::Poisoned(e)) => Some(e.into_inner()),
            Err(std::sync::TryLockError::WouldBlock) => None,
        };
        if let Some(mut state) = state {
            state.silence();
        }
    }

    pub fn is_playing(&self) -> bool {
        let state = self.shared.lock();
        state.notes.any() || !state.queue.is_empty()
    }
}

impl Drop for Player {
    fn drop(&mut self) {
        {
            let mut state = self.shared.lock();
            state.silence();
            state.closing = true;
        }
        self.shared.changed.notify_one();
        if let Some(thread) = self.thread.take() {
            let _ = thread.join();
        }
    }
}

fn run(shared: &Shared) {
    // Best effort: without it the thread still runs, only behind other work on a busy computer.
    let _ = thread_priority::set_current_thread_priority(thread_priority::ThreadPriority::Max);
    let mut state = shared.lock();
    while !state.closing {
        while let Some(bytes) = state.queue.take_due(now_ms()) {
            state.send(&bytes);
        }
        let Some(at) = state.queue.next_at() else {
            state = shared.changed.wait(state).unwrap_or_else(PoisonError::into_inner);
            continue;
        };
        let left = at - now_ms();
        if left > COARSE_MS {
            let wait = Duration::from_secs_f64((left - COARSE_MS) / 1000.0);
            state = shared.changed.wait_timeout(state, wait).unwrap_or_else(PoisonError::into_inner).0;
            continue;
        }
        drop(state); // an earlier message, or a silence, may come in meanwhile
        if left > SPIN_MS {
            thread::sleep(Duration::from_secs_f64((left - SPIN_MS).min(STEP_MS) / 1000.0));
        } else {
            std::hint::spin_loop();
        }
        state = shared.lock();
    }
}
