//! Pretend ports, for tests on computers without MIDI. "Bandmate" writes a line with the time and
//! the bytes of everything it is sent to a file; "Bandmate Clock" plays the clock of a DAW.

use crate::{Listener, Listening, Output, Port, Ports, System, now_ms};
use std::fs::{File, OpenOptions};
use std::io::Write;
use std::path::PathBuf;
use std::sync::Arc;
use std::sync::atomic::{AtomicBool, Ordering};
use std::thread;
use std::time::Duration;

pub struct Fake {
    pub log: PathBuf,
    /// The tempo of the pretend DAW. Without one it isn't playing.
    pub bpm: Option<f64>,
}

struct Log(File);
impl Output for Log {
    fn send(&mut self, bytes: &[u8]) -> Result<(), String> {
        let hex: Vec<String> = bytes.iter().map(|b| format!("{b:02x}")).collect();
        writeln!(self.0, "{:.3} {}", now_ms(), hex.join(" ")).map_err(|e| e.to_string())
    }
}

struct Playing(Arc<AtomicBool>);
impl Drop for Playing {
    fn drop(&mut self) {
        self.0.store(false, Ordering::Relaxed);
    }
}

impl System for Fake {
    fn ports(&self) -> Result<Ports, String> {
        let port = |name: &str| vec![Port { id: name.into(), name: name.into() }];
        Ok(Ports { inputs: port("Bandmate Clock"), outputs: port("Bandmate") })
    }

    fn open_output(&self, _id: &str) -> Result<Box<dyn Output>, String> {
        let file = OpenOptions::new().create(true).append(true).open(&self.log).map_err(|e| e.to_string())?;
        Ok(Box::new(Log(file)))
    }

    fn listen(&self, _id: &str, mut listener: Listener) -> Result<Listening, String> {
        let on = Arc::new(AtomicBool::new(true));
        if let Some(bpm) = self.bpm {
            let on = on.clone();
            thread::spawn(move || {
                listener(&[0xfa]);
                let (start, tick) = (now_ms(), 60_000.0 / bpm / 24.0);
                for n in 0u32.. {
                    let wait = start + f64::from(n) * tick - now_ms();
                    thread::sleep(Duration::from_secs_f64(wait.max(0.0) / 1000.0));
                    if !on.load(Ordering::Relaxed) {
                        return;
                    }
                    listener(&[0xf8]);
                }
            });
        }
        Ok(Box::new(Playing(on)))
    }
}
