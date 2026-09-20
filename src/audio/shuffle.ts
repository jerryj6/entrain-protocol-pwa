export class ShuffleBag<T> {
  private remaining: T[] = [];
  private last: T | undefined;
  constructor(private items: readonly T[], private random: () => number = Math.random) {}
  next(): T {
    if (!this.items.length) throw new Error('Music library is empty');
    if (!this.remaining.length) {
      this.remaining = [...this.items];
      for (let i = this.remaining.length - 1; i > 0; i--) {
        const j = Math.floor(this.random() * (i + 1));
        [this.remaining[i], this.remaining[j]] = [this.remaining[j]!, this.remaining[i]!];
      }
      if (this.remaining.length > 1 && this.remaining.at(-1) === this.last) {
        [this.remaining[0], this.remaining[this.remaining.length - 1]] = [this.remaining.at(-1)!, this.remaining[0]!];
      }
    }
    this.last = this.remaining.pop()!;
    return this.last;
  }
}
