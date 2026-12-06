// Everything is stored in centimetres and kilograms. These helpers show and read
// values in the user's units (cm/kg or in/lb).
export const CM_PER_IN = 2.54;
export const KG_PER_LB = 0.45359237;

const trim = (n, digits) => String(Number(n.toFixed(digits)));

export const lenValue = (cm, units, digits = 1) => (cm == null ? '' : trim(units === 'in' ? cm / CM_PER_IN : cm, digits));
export const lenUnit = (units) => (units === 'in' ? 'in' : 'cm');
export const fmtLen = (cm, units, digits = 1) => (cm == null ? 'not set' : `${lenValue(cm, units, digits)} ${lenUnit(units)}`);
export const lenToCm = (value, units) => (units === 'in' ? value * CM_PER_IN : value);

export const weightValue = (kg, units) => (kg == null ? '' : trim(units === 'in' ? kg / KG_PER_LB : kg, 1));
export const weightUnit = (units) => (units === 'in' ? 'lb' : 'kg');
export const weightToKg = (value, units) => (units === 'in' ? value * KG_PER_LB : value);

export const fmtRange = ([lo, hi], units) => `${lenValue(lo, units)}–${lenValue(hi, units)}`;

export const money = (cents, currency = 'USD') =>
  new Intl.NumberFormat('en-US', { style: 'currency', currency }).format(cents / 100);

export const fmtDate = (seconds) =>
  new Date(seconds * 1000).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });

export const fmtDateTime = (seconds) =>
  new Date(seconds * 1000).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

// "about 8 cm ease, comfortable" in the user's units.
export function areaNote(area, units) {
  if (area.kind !== 'girth') return area.word;
  const ease = Math.abs(area.ease_cm);
  if (ease < 0.5) return area.word;
  const amount = fmtLen(ease, units, units === 'in' ? 1 : 0);
  return area.ease_cm > 0 ? `about ${amount} ease, ${area.word}` : `about ${amount} smaller than you, ${area.word}`;
}
