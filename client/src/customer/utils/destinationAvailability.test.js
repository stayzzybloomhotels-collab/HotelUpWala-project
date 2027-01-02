import { describe, expect, it } from 'vitest';
import { isComingSoonDestination } from './destinationAvailability.js';

describe('isComingSoonDestination', () => {
  const destinations = [
    { name: 'Jaipur', hotels: 3 },
    { name: 'Udaipur', hotels: 0 },
  ];

  it('marks destinations without listed hotels as coming soon', () => {
    expect(isComingSoonDestination('udaipur', destinations)).toBe(true);
    expect(isComingSoonDestination('Jodhpur', destinations)).toBe(true);
  });

  it('does not mark a destination with hotels as coming soon', () => {
    expect(isComingSoonDestination('Jaipur', destinations)).toBe(false);
  });

  it('does not classify an empty city as a destination', () => {
    expect(isComingSoonDestination('', destinations)).toBe(false);
  });
});
