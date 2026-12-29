//! A drummer doesn't touch the computer for whole songs. Without this it would dim the screen, and
//! macOS would slow the app down ("App Nap") as soon as Logic covers it.

#[cfg(target_os = "macos")]
pub fn keep_awake() {
    use objc2_foundation::{NSActivityOptions, NSProcessInfo, NSString};
    let options = NSActivityOptions::UserInitiated | NSActivityOptions::LatencyCritical | NSActivityOptions::IdleDisplaySleepDisabled;
    let activity = NSProcessInfo::processInfo().beginActivityWithOptions_reason(options, &NSString::from_str("Playing along with a drummer"));
    std::mem::forget(activity); // it ends when it is dropped, and this one lasts as long as the app
}

#[cfg(windows)]
pub fn keep_awake() {
    use windows_sys::Win32::System::Power::{ES_CONTINUOUS, ES_DISPLAY_REQUIRED, ES_SYSTEM_REQUIRED, SetThreadExecutionState};
    // SAFETY: takes flags and no pointers. It holds for as long as the calling (main) thread lives.
    unsafe { SetThreadExecutionState(ES_CONTINUOUS | ES_DISPLAY_REQUIRED | ES_SYSTEM_REQUIRED) };
}

#[cfg(not(any(target_os = "macos", windows)))]
pub fn keep_awake() {}
