use bandmate_midi::{Message, Output, Player, Watchdog, now_ms};
use std::sync::atomic::{AtomicUsize, Ordering};
use std::sync::{Arc, Mutex};
use std::thread::sleep;
use std::time::Duration;

type Sent = Arc<Mutex<Vec<(f64, Vec<u8>)>>>;

struct Recorder(Sent);
impl Output for Recorder {
    fn send(&mut self, bytes: &[u8]) -> Result<(), String> {
        self.0.lock().unwrap().push((now_ms(), bytes.to_vec()));
        Ok(())
    }
}

fn player() -> (Player, Sent) {
    let sent = Sent::default();
    let player = Player::default();
    player.set_output(Some(Box::new(Recorder(sent.clone()))));
    sent.lock().unwrap().clear(); // opening an output silences it
    (player, sent)
}

fn at(at: f64, bytes: [u8; 3]) -> Message {
    Message { bytes: bytes.to_vec(), at: Some(at) }
}

fn now(bytes: [u8; 3]) -> Message {
    Message { bytes: bytes.to_vec(), at: None }
}

fn ms(ms: u64) {
    sleep(Duration::from_millis(ms));
}

fn bytes(sent: &Sent) -> Vec<Vec<u8>> {
    sent.lock().unwrap().iter().map(|(_, b)| b.clone()).collect()
}

const ON: [u8; 3] = [0x90, 60, 90];
const OFF: [u8; 3] = [0x80, 60, 0];

#[test]
fn plays_on_time_and_never_early() {
    let (player, sent) = player();
    let start = now_ms() + 100.0;
    let due: Vec<f64> = (0..100).map(|n| start + f64::from(n) * 7.3).collect();
    player.play(due.iter().map(|&t| at(t, ON)).collect()).unwrap();
    ms(1000);
    let sent = sent.lock().unwrap();
    assert_eq!(sent.len(), due.len());
    let mut late: Vec<f64> = sent.iter().zip(&due).map(|((t, _), due)| t - due).collect();
    late.sort_by(f64::total_cmp);
    println!("late by: median {:.3} ms, 95th {:.3} ms, worst {:.3} ms", late[50], late[95], late[99]);
    assert!(late[0] >= 0.0);
    // Generous, for shared build machines. The numbers above are the ones to read.
    assert!(late[50] < 5.0, "half of the notes were {:.1} ms late or more", late[50]);
}

#[test]
fn an_earlier_message_overtakes_one_that_is_waiting() {
    let (player, sent) = player();
    let t = now_ms();
    player.play(vec![at(t + 60.0, OFF)]).unwrap();
    ms(5);
    player.play(vec![at(t + 30.0, ON)]).unwrap();
    ms(120);
    assert_eq!(bytes(&sent), [ON, OFF]);
}

#[test]
fn right_away_keeps_the_order() {
    let (player, sent) = player();
    player.play(vec![now(ON), now(OFF), now(ON), now(OFF)]).unwrap();
    ms(50);
    assert_eq!(bytes(&sent), [ON, OFF, ON, OFF]);
}

#[test]
fn silence_drops_what_waits_and_stops_what_sounds() {
    let (player, sent) = player();
    player.play(vec![now(ON), at(now_ms() + 1000.0, [0x99, 36, 90])]).unwrap(); // far enough for a busy machine that oversleeps
    ms(30);
    assert!(player.silence());
    let after = bytes(&sent);
    assert_eq!(after[..2], [ON, OFF]);
    assert_eq!(after.len(), 2 + 16, "and All Notes Off on every channel");
    ms(1100);
    assert_eq!(sent.lock().unwrap().len(), after.len(), "the waiting drum never plays");
    assert!(!player.is_playing());
    assert!(!player.silence(), "nothing left to stop");
}

#[test]
fn closing_and_changing_outputs_leave_no_note_behind() {
    let (player, first) = player();
    player.play(vec![now(ON)]).unwrap();
    ms(30);
    let second = Sent::default();
    player.set_output(Some(Box::new(Recorder(second.clone()))));
    assert!(bytes(&first).contains(&OFF.to_vec()));
    player.play(vec![now(ON)]).unwrap();
    ms(30);
    drop(player);
    assert!(bytes(&second).contains(&OFF.to_vec()));
}

#[test]
fn says_when_a_message_could_not_be_sent() {
    struct Broken;
    impl Output for Broken {
        fn send(&mut self, _: &[u8]) -> Result<(), String> {
            Err("unplugged".into())
        }
    }
    let player = Player::default();
    assert!(player.play(vec![now(ON)]).is_err(), "no output yet");
    player.set_output(Some(Box::new(Broken)));
    assert_eq!(player.play(vec![now(ON)]), Ok(()));
    ms(30);
    assert_eq!(player.play(vec![]), Err("unplugged".into()));
    assert_eq!(player.play(vec![]), Ok(()), "said once");
}

#[test]
fn a_window_that_stops_answering_is_silenced_once() {
    let (player, sent) = player();
    let player = Arc::new(player);
    let told = Arc::new(AtomicUsize::new(0));
    let count = told.clone();
    let watchdog = Watchdog::new(&player, Duration::from_millis(200), move || {
        count.fetch_add(1, Ordering::SeqCst);
    });
    player.play(vec![now(ON)]).unwrap();
    for _ in 0..8 {
        watchdog.alive();
        ms(50);
    }
    assert_eq!(bytes(&sent), [ON], "left alone while it answers");
    ms(600);
    assert!(bytes(&sent).contains(&OFF.to_vec()));
    assert_eq!(told.load(Ordering::SeqCst), 1);
}

#[test]
fn a_quiet_window_that_stops_answering_is_not_told_so() {
    let player = Arc::new(player().0);
    let told = Arc::new(AtomicUsize::new(0));
    let count = told.clone();
    let watchdog = Watchdog::new(&player, Duration::from_millis(100), move || {
        count.fetch_add(1, Ordering::SeqCst);
    });
    watchdog.alive();
    ms(300);
    assert_eq!(told.load(Ordering::SeqCst), 0);
}
