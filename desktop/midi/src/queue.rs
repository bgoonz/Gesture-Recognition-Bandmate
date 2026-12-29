//! Messages waiting for their time, earliest first. Two for the same time keep the order they came in.

use serde::Deserialize;
use std::cmp::Ordering;
use std::collections::BinaryHeap;

#[derive(Clone, Debug, Deserialize, PartialEq)]
pub struct Message {
    pub bytes: Vec<u8>,
    /// When to play it, on the `now_ms` clock. Right away without one.
    pub at: Option<f64>,
}

struct Waiting {
    at: f64,
    order: u64,
    bytes: Vec<u8>,
}

impl Ord for Waiting {
    // Reversed, because BinaryHeap gives the greatest first.
    fn cmp(&self, other: &Self) -> Ordering {
        other.at.total_cmp(&self.at).then(other.order.cmp(&self.order))
    }
}
impl PartialOrd for Waiting {
    fn partial_cmp(&self, other: &Self) -> Option<Ordering> {
        Some(self.cmp(other))
    }
}
impl PartialEq for Waiting {
    fn eq(&self, other: &Self) -> bool {
        self.cmp(other) == Ordering::Equal
    }
}
impl Eq for Waiting {}

#[derive(Default)]
pub struct Queue {
    heap: BinaryHeap<Waiting>,
    added: u64,
}

impl Queue {
    pub fn add(&mut self, bytes: Vec<u8>, at: f64) {
        self.added += 1;
        self.heap.push(Waiting { at, order: self.added, bytes });
    }

    /// When the next message is due.
    pub fn next_at(&self) -> Option<f64> {
        self.heap.peek().map(|w| w.at)
    }

    pub fn take_due(&mut self, now: f64) -> Option<Vec<u8>> {
        if self.next_at()? > now {
            return None;
        }
        self.heap.pop().map(|w| w.bytes)
    }

    pub fn clear(&mut self) {
        self.heap.clear();
    }

    pub fn is_empty(&self) -> bool {
        self.heap.is_empty()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn earliest_first_and_ties_in_order() {
        let mut q = Queue::default();
        q.add(vec![3], 20.0);
        q.add(vec![1], 10.0);
        q.add(vec![2], 10.0);
        assert_eq!(q.next_at(), Some(10.0));
        assert_eq!(q.take_due(9.9), None);
        assert_eq!(q.take_due(10.0), Some(vec![1]));
        assert_eq!(q.take_due(10.0), Some(vec![2]));
        assert_eq!(q.take_due(10.0), None);
        assert_eq!(q.take_due(20.0), Some(vec![3]));
        assert!(q.is_empty());
    }
}
