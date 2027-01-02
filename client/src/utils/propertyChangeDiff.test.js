import { describe, expect, it } from 'vitest';
import {
  flattenChangedValues, orderPropertyRequests, propertyChangeDiff, summarizePropertyChange,
} from './propertyChangeDiff.js';

describe('property change request presentation', () => {
  it('shows only added and removed photo thumbnails when previous values are available', () => {
    const request = {
      operation: 'remove_photo',
      oldValue: { images: [{ url: 'https://test.local/removed.jpg' }] },
      newValue: { images: [] },
    };
    const diff = propertyChangeDiff(request);
    expect(diff.hasPreviousValues).toBe(true);
    expect(diff.photos).toEqual([{ action: 'Removed', image: request.oldValue.images[0] }]);
    expect(summarizePropertyChange(request, diff)).toBe('1 photo removed');
  });

  it('uses amenity names and marks changed, added, and removed rule values', () => {
    const request = {
      operation: 'amenities_rules_update',
      oldValue: {
        amenities: ['old-id', 'kept-id'],
        policies: { petsAllowed: false, other: ['Quiet hours', 'No smoking'] },
      },
      newValue: {
        amenities: ['new-id', 'kept-id'],
        policies: { petsAllowed: true, other: ['Quiet hours', 'No smoking indoors', 'No parties'] },
      },
    };
    const diff = propertyChangeDiff(request, new Map([['old-id', 'Old amenity'], ['new-id', 'New amenity']]));
    expect(diff.amenities).toEqual([
      { action: 'Added', name: 'New amenity' },
      { action: 'Removed', name: 'Old amenity' },
    ]);
    expect(diff.policies).toEqual([{ label: 'Pets allowed', before: false, after: true }]);
    expect(diff.rules).toEqual({
      changed: [{ before: 'No smoking', after: 'No smoking indoors' }],
      added: ['No parties'],
      removed: [],
    });
    expect(summarizePropertyChange(request, diff)).toContain('1 amenity added');
  });

  it('does not invent a diff for legacy requests without previous values and sorts pending first', () => {
    const legacy = { operation: 'add_photos', status: 'rejected', submittedAt: '2026-01-02', newValue: { images: [{ url: 'x' }] } };
    expect(propertyChangeDiff(legacy).hasPreviousValues).toBe(false);
    const ordered = orderPropertyRequests([
      { status: 'rejected', submittedAt: '2026-01-03' },
      { status: 'withdrawn', submittedAt: '2026-01-04' },
      { status: 'approved', submittedAt: '2026-01-05' },
      { status: 'pending', submittedAt: '2026-01-01' },
    ]);
    expect(ordered.map((request) => request.status)).toEqual(['pending', 'approved', 'withdrawn', 'rejected']);
  });

  it('flattens generic admin comparisons without exposing identifier fields', () => {
    expect(flattenChangedValues(
      { _id: 'internal-id', policies: { petsAllowed: false } },
      { _id: 'internal-id', policies: { petsAllowed: true } },
    )).toEqual([{
      key: 'policies.petsAllowed',
      before: false,
      after: true,
      hasBefore: true,
      hasAfter: true,
    }]);
  });
});
