type Listener<T> = (state: T) => void;

/**
 * Minimal observable store. Keeps a single state object and notifies
 * subscribers whenever `setState` is called. Used instead of a framework
 * (Redux/Zustand) to keep the frontend dependency-light, as required by
 * ARCHITECTURE.md ("No Redis/extra infra unless proven necessary").
 */
export class Store<T> {
  private state: T;
  private listeners = new Set<Listener<T>>();

  constructor(initialState: T) {
    this.state = initialState;
  }

  getState(): T {
    return this.state;
  }

  setState(partial: Partial<T>) {
    this.state = { ...this.state, ...partial };
    this.listeners.forEach((listener) => listener(this.state));
  }

  subscribe(listener: Listener<T>): () => void {
    this.listeners.add(listener);
    listener(this.state);
    return () => this.listeners.delete(listener);
  }
}
