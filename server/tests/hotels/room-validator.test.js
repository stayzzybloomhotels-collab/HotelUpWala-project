import { describe, expect, it } from 'vitest';
import { createRoom, updateRoom } from '../../src/modules/hotels/validators/hotel.validator.js';

const validRoom = {
  roomName: 'Deluxe Room',
  maxAdults: 2,
  maxGuests: 3,
  totalRooms: 2,
  basePrice: 5000,
};

describe('room request validation', () => {
  it('limits room inclusions to 15 non-empty values of at most 80 characters', () => {
    expect(createRoom.parse({ ...validRoom, inclusions: ['Breakfast included'] }).inclusions)
      .toEqual(['Breakfast included']);
    expect(() => createRoom.parse({
      ...validRoom,
      inclusions: Array.from({ length: 16 }, (_, index) => `Inclusion ${index + 1}`),
    })).toThrow();
    expect(() => createRoom.parse({ ...validRoom, inclusions: ['x'.repeat(81)] })).toThrow();
    expect(() => createRoom.parse({ ...validRoom, inclusions: ['   '] })).toThrow();
  });

  it('defaults maxChildren only for creation and keeps update payloads sparse', () => {
    expect(createRoom.parse(validRoom).maxChildren).toBe(0);
    expect(updateRoom.parse({ basePrice: 5400 })).toEqual({ basePrice: 5400 });
  });
});
