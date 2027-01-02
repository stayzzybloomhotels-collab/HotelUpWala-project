const owns = (object, key) => Object.prototype.hasOwnProperty.call(object || {}, key);

function valueId(value) {
  return String(value?._id || value?.id || value);
}

function sameValue(left, right) {
  if (Array.isArray(left) && Array.isArray(right)) {
    return left.length === right.length && left.every((value, index) => sameValue(value, right[index]));
  }
  if (left && right && typeof left === 'object' && typeof right === 'object') {
    const leftKeys = Object.keys(left).filter((key) => key !== '_id' && key !== 'id');
    const rightKeys = Object.keys(right).filter((key) => key !== '_id' && key !== 'id');
    return leftKeys.length === rightKeys.length && leftKeys.every((key) => owns(right, key) && sameValue(left[key], right[key]));
  }
  return left === right;
}

function diffRules(before, after) {
  const rows = before.length + 1;
  const columns = after.length + 1;
  const lcs = Array.from({ length: rows }, () => Array(columns).fill(0));
  for (let i = before.length - 1; i >= 0; i -= 1) {
    for (let j = after.length - 1; j >= 0; j -= 1) {
      lcs[i][j] = before[i] === after[j]
        ? lcs[i + 1][j + 1] + 1
        : Math.max(lcs[i + 1][j], lcs[i][j + 1]);
    }
  }

  const keptBefore = new Set();
  const keptAfter = new Set();
  let i = 0;
  let j = 0;
  while (i < before.length && j < after.length) {
    if (before[i] === after[j]) {
      keptBefore.add(i);
      keptAfter.add(j);
      i += 1;
      j += 1;
    } else if (lcs[i + 1][j] >= lcs[i][j + 1]) {
      i += 1;
    } else {
      j += 1;
    }
  }

  const removed = before.filter((_, index) => !keptBefore.has(index));
  const added = after.filter((_, index) => !keptAfter.has(index));
  const changedCount = Math.min(removed.length, added.length);
  return {
    changed: Array.from({ length: changedCount }, (_, index) => ({ before: removed[index], after: added[index] })),
    added: added.slice(changedCount),
    removed: removed.slice(changedCount),
  };
}

export function propertyChangeDiff(request, amenityNames = new Map()) {
  const oldValue = request?.oldValue;
  const newValue = request?.newValue;
  const diff = { hasPreviousValues: false, photos: [], amenities: [], policies: [], rules: { added: [], removed: [], changed: [] } };

  if (['add_photos', 'remove_photo'].includes(request?.operation)) {
    if (!owns(oldValue, 'images') || !owns(newValue, 'images')) return diff;
    diff.hasPreviousValues = true;
    const oldImages = Array.isArray(oldValue.images) ? oldValue.images : [];
    const newImages = Array.isArray(newValue.images) ? newValue.images : [];
    const newKeys = new Set(newImages.map((image) => String(image.publicId || image.url || image._id)));
    const oldKeys = new Set(oldImages.map((image) => String(image.publicId || image.url || image._id)));
    diff.photos = [
      ...newImages.filter((image) => !oldKeys.has(String(image.publicId || image.url || image._id))).map((image) => ({ action: 'Added', image })),
      ...oldImages.filter((image) => !newKeys.has(String(image.publicId || image.url || image._id))).map((image) => ({ action: 'Removed', image })),
    ];
    return diff;
  }

  if (request?.operation !== 'amenities_rules_update') return diff;

  if (owns(oldValue, 'amenities') && owns(newValue, 'amenities')) {
    diff.hasPreviousValues = true;
    const oldIds = new Set((oldValue.amenities || []).map(valueId));
    const newIds = new Set((newValue.amenities || []).map(valueId));
    diff.amenities = [
      ...[...newIds].filter((id) => !oldIds.has(id)).map((id) => ({ action: 'Added', name: amenityNames.get(id) || 'Unavailable amenity' })),
      ...[...oldIds].filter((id) => !newIds.has(id)).map((id) => ({ action: 'Removed', name: amenityNames.get(id) || 'Unavailable amenity' })),
    ];
  }

  const oldPolicies = oldValue?.policies || {};
  const newPolicies = newValue?.policies || {};
  const policyLabels = {
    idRequired: 'Photo ID required',
    petsAllowed: 'Pets allowed',
    smokingAllowed: 'Smoking allowed',
  };
  for (const [key, label] of Object.entries(policyLabels)) {
    if (owns(oldPolicies, key) && owns(newPolicies, key) && oldPolicies[key] !== newPolicies[key]) {
      diff.hasPreviousValues = true;
      diff.policies.push({ label, before: oldPolicies[key], after: newPolicies[key] });
    }
  }
  if (owns(oldPolicies, 'other') && owns(newPolicies, 'other')) {
    diff.hasPreviousValues = true;
    diff.rules = diffRules(oldPolicies.other || [], newPolicies.other || []);
  }
  return diff;
}

export function orderPropertyRequests(requests = []) {
  return [...requests].sort((left, right) => {
    const pendingOrder = Number(right.status === 'pending') - Number(left.status === 'pending');
    if (pendingOrder) return pendingOrder;
    return new Date(right.submittedAt || 0).getTime() - new Date(left.submittedAt || 0).getTime();
  });
}

export function summarizePropertyChange(request, diff) {
  if (!diff.hasPreviousValues) return '';
  if (diff.photos.length) {
    const added = diff.photos.filter((item) => item.action === 'Added').length;
    const removed = diff.photos.length - added;
    return [added && `${added} photo${added === 1 ? '' : 's'} added`, removed && `${removed} photo${removed === 1 ? '' : 's'} removed`].filter(Boolean).join(', ');
  }
  const addedAmenities = diff.amenities.filter((item) => item.action === 'Added').length;
  const removedAmenities = diff.amenities.length - addedAmenities;
  const amenityUnit = (count) => count === 1 ? 'amenity' : 'amenities';
  const parts = [
    addedAmenities && `${addedAmenities} ${amenityUnit(addedAmenities)} added`,
    removedAmenities && `${removedAmenities} ${amenityUnit(removedAmenities)} removed`,
    diff.rules.added.length && `${diff.rules.added.length} rule${diff.rules.added.length === 1 ? '' : 's'} added`,
    diff.rules.removed.length && `${diff.rules.removed.length} rule${diff.rules.removed.length === 1 ? '' : 's'} removed`,
    diff.rules.changed.length && `${diff.rules.changed.length} rule${diff.rules.changed.length === 1 ? '' : 's'} changed`,
    diff.policies.length && `${diff.policies.length} rule setting${diff.policies.length === 1 ? '' : 's'} changed`,
  ].filter(Boolean);
  return parts.join(', ') || (request.operation === 'amenities_rules_update' ? 'No differences' : '');
}

export function formatPropertyChangeDate(value) {
  if (!value) return 'Date unavailable';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? 'Date unavailable' : date.toLocaleString();
}

export function flattenChangedValues(before, after) {
  const flatten = (value, prefix = '', output = new Map()) => {
    if (value === null || typeof value !== 'object' || value instanceof Date) {
      output.set(prefix, value);
      return output;
    }
    if (Array.isArray(value)) {
      if (value.every((item) => item === null || ['string', 'number', 'boolean'].includes(typeof item))) {
        output.set(prefix, value.join(', '));
      } else {
        output.set(prefix, `${value.length} entries`);
      }
      return output;
    }
    for (const [key, nested] of Object.entries(value)) {
      if (['_id', 'id', 'hotelId', 'vendorId', 'roomId', 'images', 'amenities'].includes(key)) continue;
      flatten(nested, prefix ? `${prefix}.${key}` : key, output);
    }
    return output;
  };
  const oldFields = flatten(before || {});
  const newFields = flatten(after || {});
  const keys = after === null
    ? new Set(oldFields.keys())
    : new Set(newFields.keys());
  return [...keys].filter((key) => !sameValue(oldFields.get(key), newFields.get(key))).map((key) => ({
    key,
    before: oldFields.get(key),
    after: newFields.get(key),
    hasBefore: oldFields.has(key),
    hasAfter: newFields.has(key),
  }));
}
