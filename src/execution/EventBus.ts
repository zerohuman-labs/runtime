// ─── Event Bus ──────────────────────────────────────────────────────────────
// Structured event emitter for runtime observability.

import type { RuntimeEvent, RuntimeEventType } from '../types/protocol.js';

export type EventHandler = (event: RuntimeEvent) => void;

export class EventBus {
  private handlers: Map<string, EventHandler[]> = new Map();
  private allHandlers: EventHandler[] = [];
  private eventLog: RuntimeEvent[] = [];

  /** Subscribe to a specific event type */
  on(type: RuntimeEventType, handler: EventHandler): void {
    const existing = this.handlers.get(type) || [];
    existing.push(handler);
    this.handlers.set(type, existing);
  }

  /** Subscribe to all events */
  onAny(handler: EventHandler): void {
    this.allHandlers.push(handler);
  }

  /** Emit an event */
  emit(type: RuntimeEventType, data: Record<string, unknown> = {}): RuntimeEvent {
    const event: RuntimeEvent = {
      type,
      timestamp: new Date().toISOString(),
      data,
    };

    this.eventLog.push(event);

    // Notify specific handlers
    const handlers = this.handlers.get(type);
    if (handlers) {
      for (const h of handlers) h(event);
    }

    // Notify global handlers
    for (const h of this.allHandlers) h(event);

    return event;
  }

  /** Get all recorded events */
  getLog(): RuntimeEvent[] {
    return [...this.eventLog];
  }

  /** Clear the event log */
  clear(): void {
    this.eventLog = [];
  }
}
