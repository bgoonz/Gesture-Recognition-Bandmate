//! Notices when the window stops answering while music plays.

use crate::player::Player;
use std::sync::{Arc, Mutex, PoisonError, Weak};
use std::thread;
use std::time::{Duration, Instant};

pub struct Watchdog {
    /// The last sign of life. None: not watching, because there is no page or it was given up on.
    last: Arc<Mutex<Option<Instant>>>,
}

impl Watchdog {
    /// Silence `player` when nothing is heard for `patience`, then call `on_silenced`.
    pub fn new(player: &Arc<Player>, patience: Duration, on_silenced: impl Fn() + Send + 'static) -> Self {
        let last = Arc::new(Mutex::new(None));
        let (watched, player) = (Arc::downgrade(&last), Arc::downgrade(player));
        thread::Builder::new()
            .name("midi-watchdog".into())
            .spawn(move || watch(&watched, &player, patience, on_silenced))
            .expect("the system can start a thread");
        Self { last }
    }

    pub fn alive(&self) {
        *self.last.lock().unwrap_or_else(PoisonError::into_inner) = Some(Instant::now());
    }
}

fn watch(last: &Weak<Mutex<Option<Instant>>>, player: &Weak<Player>, patience: Duration, on_silenced: impl Fn()) {
    loop {
        thread::sleep(patience / 10);
        let (Some(last), Some(player)) = (last.upgrade(), player.upgrade()) else { return };
        let mut last = last.lock().unwrap_or_else(PoisonError::into_inner);
        if last.is_some_and(|at| at.elapsed() > patience) {
            *last = None;
            drop(last);
            if player.silence() {
                on_silenced();
            }
        }
    }
}
