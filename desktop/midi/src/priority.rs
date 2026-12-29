//! Puts the calling thread ahead of ordinary work. Best effort: refused, it still runs, only later
//! when the computer is busy.

#[cfg(not(target_os = "macos"))]
pub fn raise() {
    let _ = thread_priority::set_current_thread_priority(thread_priority::ThreadPriority::Max);
}

/// macOS lets even its most important ordinary threads oversleep, to save power. The threads that
/// play sound are of another kind, which say how soon they have to run. This makes it one of those.
#[cfg(target_os = "macos")]
#[allow(deprecated)] // libc would rather these came from another crate
pub fn raise() {
    use libc::{THREAD_TIME_CONSTRAINT_POLICY, THREAD_TIME_CONSTRAINT_POLICY_COUNT};
    let mut base = libc::mach_timebase_info { numer: 0, denom: 0 };
    // SAFETY: fills in the struct it is given.
    if unsafe { libc::mach_timebase_info(&mut base) } != 0 || base.numer == 0 {
        return;
    }
    let ticks = |micros: u64| (micros * 1000 * u64::from(base.denom) / u64::from(base.numer)) as u32;
    let mut policy = libc::thread_time_constraint_policy {
        period: 0,                // no fixed rhythm
        computation: ticks(500),  // at most this much work at a time: the end of a wait is spun
        constraint: ticks(1_000), // and it has to be done this soon
        preemptible: 1,
    };
    // SAFETY: the policy is of the kind and size named, and the call only reads it.
    unsafe {
        libc::thread_policy_set(
            libc::pthread_mach_thread_np(libc::pthread_self()),
            THREAD_TIME_CONSTRAINT_POLICY as _,
            (&raw mut policy).cast(),
            THREAD_TIME_CONSTRAINT_POLICY_COUNT,
        );
    }
}
