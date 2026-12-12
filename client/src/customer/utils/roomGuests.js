export const DEFAULT_ROOM_GUESTS = [{ adults: 3, children: 0 }];

export function isValidRoomGuests(roomGuests) {
  return Array.isArray(roomGuests)
    && roomGuests.length >= 1
    && roomGuests.length <= 4
    && roomGuests.every((room) => room && (
      Number.isInteger(room.adults)
      && room.adults >= 1
      && room.adults <= 3
      && Number.isInteger(room.children)
      && room.children >= 0
      && room.adults + room.children <= 3
    ));
}

export function getRoomGuestTotals(roomGuests) {
  return roomGuests.reduce(
    (totals, room) => ({
      adults: totals.adults + room.adults,
      children: totals.children + room.children,
    }),
    { adults: 0, children: 0 },
  );
}

function distributeLegacyGuests({ rooms = 1, adults = 3, children = 0 } = {}) {
  const roomCount = Number(rooms);
  const adultCount = Number(adults);
  const childCount = Number(children);
  if (
    !Number.isInteger(roomCount)
    || roomCount < 1
    || roomCount > 4
    || !Number.isInteger(adultCount)
    || adultCount < roomCount
    || !Number.isInteger(childCount)
    || childCount < 0
    || adultCount + childCount > roomCount * 3
  ) {
    return DEFAULT_ROOM_GUESTS.map((room) => ({ ...room }));
  }

  const adultsPerRoom = Math.floor(adultCount / roomCount);
  const extraAdults = adultCount % roomCount;
  const allocation = Array.from({ length: roomCount }, (_, index) => ({
    adults: adultsPerRoom + (index < extraAdults ? 1 : 0),
    children: 0,
  }));
  let remainingChildren = childCount;
  for (const room of allocation) {
    const added = Math.min(3 - room.adults, remainingChildren);
    room.children += added;
    remainingChildren -= added;
  }
  return remainingChildren === 0 ? allocation : DEFAULT_ROOM_GUESTS.map((room) => ({ ...room }));
}

export function parseRoomGuests(value, legacy = {}) {
  let parsed = value;
  if (typeof value === 'string') {
    try {
      parsed = JSON.parse(value);
    } catch {
      parsed = null;
    }
  }

  if (isValidRoomGuests(parsed)) {
    const totals = getRoomGuestTotals(parsed);
    const requestedRooms = legacy.rooms === undefined ? parsed.length : Number(legacy.rooms);
    const requestedAdults = legacy.adults === undefined ? totals.adults : Number(legacy.adults);
    const requestedChildren = legacy.children === undefined ? totals.children : Number(legacy.children);
    if (
      requestedRooms === parsed.length
      && requestedAdults === totals.adults
      && requestedChildren === totals.children
    ) {
      return parsed.map((room) => ({ ...room }));
    }
  }

  return distributeLegacyGuests(legacy);
}

export function roomGuestSearchParams(roomGuests) {
  const totals = getRoomGuestTotals(roomGuests);
  return {
    rooms: String(roomGuests.length),
    adults: String(totals.adults),
    children: String(totals.children),
    roomGuests: JSON.stringify(roomGuests),
  };
}
