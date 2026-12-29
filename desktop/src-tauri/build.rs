fn main() {
    tauri_build::try_build(tauri_build::Attributes::new().app_manifest(tauri_build::AppManifest::new().commands(&[
        "midi_connect",
        "midi_listen",
        "midi_play",
        "midi_alive",
    ])))
    .expect("the app's settings are valid");
}
