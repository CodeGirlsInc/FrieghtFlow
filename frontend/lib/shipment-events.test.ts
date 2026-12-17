import { emitShipmentEvent, onShipmentEvent } from './shipment-events';

describe('shipment events', () => {
  it('notifies subscribers until they unsubscribe', () => {
    const listener = jest.fn();
    const off = onShipmentEvent(listener);
    emitShipmentEvent('s1');
    off();
    emitShipmentEvent('s2');

    expect(listener.mock.calls).toEqual([['s1']]);
  });
});
