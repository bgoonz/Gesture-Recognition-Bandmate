// No console window behind the app on Windows.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod awake;
mod midi;
mod window;

use midi::Midi;
use std::sync::Arc;
use tauri::{Manager, RunEvent, WindowEvent};

fn main() {
    #[cfg_attr(not(target_os = "macos"), allow(unused_mut))]
    let mut builder = tauri::Builder::default()
        // Two copies would play every note twice. The second one brings the first to the front.
        .plugin(tauri_plugin_single_instance::init(|app, _, _| window::focus(app)))
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_window_state::Builder::default().build())
        .invoke_handler(tauri::generate_handler![midi::midi_connect, midi::midi_listen, midi::midi_play, midi::midi_alive])
        .setup(|app| {
            let midi = Arc::new(Midi::new());
            silence_on_crash_or_kill(&midi);
            app.manage(midi);
            window::open(app)?;
            awake::keep_awake();
            Ok(())
        })
        // The page is loading or reloading: whatever it was playing, it no longer knows about.
        .on_page_load(|webview, _| webview.state::<Arc<Midi>>().silence());
    #[cfg(target_os = "macos")]
    {
        // The page crashed. Silence now rather than when the watchdog notices, and start it again.
        builder = builder.on_web_content_process_terminate(|webview| {
            webview.state::<Arc<Midi>>().silence();
            let _ = webview.reload();
        });
    }
    let app = builder.build(tauri::generate_context!()).expect("the app can start");
    app.run(|app, event| {
        if matches!(event, RunEvent::Exit | RunEvent::WindowEvent { event: WindowEvent::Destroyed, .. }) {
            app.state::<Arc<Midi>>().silence();
        }
    });
}

/// Nothing can be done when the system kills the app outright. For everything short of that:
fn silence_on_crash_or_kill(midi: &Arc<Midi>) {
    let on_crash = midi.clone();
    let report = std::panic::take_hook();
    std::panic::set_hook(Box::new(move |info| {
        on_crash.try_silence();
        report(info);
    }));
    let on_kill = midi.clone();
    let _ = ctrlc::set_handler(move || {
        on_kill.silence();
        std::process::exit(0);
    });
}
