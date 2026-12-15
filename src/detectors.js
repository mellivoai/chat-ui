// Standalone fallback for apps that don't need core's mixed-content parser.
export class TextDetectors {
  constructor() {
    this.entries = new Map();
  }
  register(detector) {
    if (typeof detector?.detect !== 'function')
      throw TypeError('Expected detector.detect');
    this.entries.set(detector.id ?? detector, detector);
    return this;
  }
  detect(value) {
    let best = null;
    for (const detector of [...this.entries.values()].sort(
      (a, b) => (b.priority ?? 0) - (a.priority ?? 0),
    )) {
      const match = detector.detect(value);
      if (match && (!best || match.confidence > best.confidence)) best = match;
    }
    return best;
  }
}
