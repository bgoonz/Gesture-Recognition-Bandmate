/** A fixed-size log that drops its oldest entry when full, without copying the rest. */
export class RingLog<T> {
  private items: T[] = [];
  private head = 0; // where the next entry goes once full (= the oldest entry)

  constructor(readonly capacity: number) {}

  push(item: T) {
    if (this.items.length < this.capacity) this.items.push(item);
    else {
      this.items[this.head] = item;
      this.head = (this.head + 1) % this.capacity;
    }
  }

  clear() {
    this.items = [];
    this.head = 0;
  }

  /** A copy, newest first. */
  newestFirst(): T[] {
    const n = this.items.length;
    return Array.from({ length: n }, (_, i) => this.items[(this.head + n - 1 - i) % n]);
  }
}
