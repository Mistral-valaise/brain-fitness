/**
 * Storage abstraction for active training rooms.
 * Currently backed by an in-process Map (`InMemoryRoomStore`) to keep the
 * OpenShift Developer Sandbox footprint minimal (no DB pod required).
 * Can be swapped for a Redis or PostgreSQL adapter in future iterations
 * without changing room engine logic.
 */
export class InMemoryRoomStore {
  constructor() {
    this._map = new Map();
  }

  get(code) {
    return this._map.get(code);
  }

  set(code, room) {
    this._map.set(code, room);
  }

  has(code) {
    return this._map.has(code);
  }

  delete(code) {
    return this._map.delete(code);
  }

  entries() {
    return this._map.entries();
  }

  values() {
    return this._map.values();
  }

  get size() {
    return this._map.size;
  }
}
