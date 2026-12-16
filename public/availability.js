export const tallinnDate = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Tallinn' });

export function reservationDates(order, today) {
  if (order.stage !== 'out') return { start: order.pickup, end: order.due };
  const start = order.issuedDate || order.pickup;
  // Until an overdue rental is returned, count it against today's stock.
  return { start, end: order.due < today ? today : order.due };
}

export function bookableQuantity(item, orders, start, end, today, excludeOrderId) {
  const changes = new Map();
  for (const order of orders) {
    if (order.id === excludeOrderId || order.stage === 'returned') continue;
    const window = reservationDates(order, today);
    if (window.start > end || window.end < start) continue;

    const line = order.lines.find(line => line.id === item.id);
    if (!line) continue;
    const enters = window.start < start ? start : window.start;
    // The suffix places a release after all pickups on the same calendar day.
    const leaves = (window.end > end ? end : window.end) + 'T';
    changes.set(enters, (changes.get(enters) || 0) + line.qty);
    changes.set(leaves, (changes.get(leaves) || 0) - line.qty);
  }

  let reserved = 0;
  let peak = 0;
  for (const day of [...changes.keys()].sort()) {
    reserved += changes.get(day);
    peak = Math.max(peak, reserved);
  }
  return Math.max(0, item.quantity - peak);
}
