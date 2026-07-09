/**
 * Collects undo actions alongside a sequence of mutations so a failure
 * partway through can restore the previous state. Undos run in reverse
 * registration order; a failing undo is skipped so the rest still run
 * (rollback is best-effort — better to clean four of five artifacts
 * than none).
 */
export class Rollback {
  #undos = [];

  add(undo) {
    this.#undos.push(undo);
  }

  async run() {
    for (const undo of [...this.#undos].reverse()) {
      try {
        await undo();
      } catch {
        // Best-effort: keep unwinding.
      }
    }
  }
}
