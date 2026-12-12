import { describe, expect, it } from 'vitest';
import {
  getRoomGuestTotals,
  isValidRoomGuests,
  parseRoomGuests,
  roomGuestSearchParams,
} from './roomGuests.js';

describe('room-wise guest selection', () => {
  it('defaults to one room with three adults and no children', () => {
    expect(parseRoomGuests()).toEqual([{ adults: 3, children: 0 }]);
  });

  it('allocates legacy aggregate totals across two rooms without losing counts', () => {
    const rooms = parseRoomGuests(undefined, { rooms: '2', adults: '4', children: '1' });
    expect(rooms).toEqual([{ adults: 2, children: 1 }, { adults: 2, children: 0 }]);
    expect(getRoomGuestTotals(rooms)).toEqual({ adults: 4, children: 1 });
  });

  it.each([
    [{ adults: 2, children: 1 }],
    [{ adults: 1, children: 2 }],
    [{ adults: 3, children: 0 }],
    [{ adults: 1, children: 0 }, { adults: 2, children: 1 }],
    [{ adults: 1, children: 0 }, { adults: 1, children: 0 }, { adults: 1, children: 0 }, { adults: 1, children: 0 }],
  ])('accepts a valid per-room party: %j', (...rooms) => {
    expect(isValidRoomGuests(rooms)).toBe(true);
  });

  it.each([
    [{ adults: 4, children: 0 }],
    [{ adults: 3, children: 1 }],
    [{ adults: 2, children: 2 }],
    [{ adults: 0, children: 1 }],
    [{ adults: 1, children: 0 }, { adults: 1, children: 0 }, { adults: 1, children: 0 }, { adults: 1, children: 0 }, { adults: 1, children: 0 }],
  ])('rejects invalid room-wise parties: %j', (...rooms) => {
    expect(isValidRoomGuests(rooms)).toBe(false);
  });

  it('serializes room details with consistent aggregate counts for search', () => {
    expect(roomGuestSearchParams([
      { adults: 2, children: 1 },
      { adults: 2, children: 0 },
    ])).toEqual({
      rooms: '2',
      adults: '4',
      children: '1',
      roomGuests: '[{"adults":2,"children":1},{"adults":2,"children":0}]',
    });
  });
});
