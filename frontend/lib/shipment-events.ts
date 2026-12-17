type Listener = (shipmentId: string) => void;

const listeners = new Set<Listener>();

/** Fan-out for socket shipment events, so pages can refetch without a second socket handler. */
export function onShipmentEvent(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function emitShipmentEvent(shipmentId: string): void {
  listeners.forEach((listener) => listener(shipmentId));
}
