// The backend serializes naive UTC datetimes (no offset): read them as UTC,
// not as local time
export function parseServerDate(value) {
  if (!value) return null;
  const hasOffset = /([zZ]|[+-]\d{2}:?\d{2})$/.test(value);
  return new Date(hasOffset ? value : `${value}Z`);
}
