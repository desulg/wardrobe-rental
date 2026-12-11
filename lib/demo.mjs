export function demoData() {
  const relative = (days) => {
    const date = new Date();
    date.setUTCDate(date.getUTCDate() + days);
    return date.toLocaleDateString('sv-SE', { timeZone: 'Europe/Tallinn' });
  };
  const items = [
    ['Hõbedane litrikleit', 'S / M', 4500, 3],
    ['Roosa sulgedega keep', 'Üks suurus', 3500, 2],
    ['Must sametkostüüm', 'M', 5000, 2],
    ['Diskokombinesoon', 'L', 5500, 1],
    ['Pärlitega peaehe', 'Üks suurus', 1500, 4]
  ].map(([name, size, price, quantity], id) => ({ id: String(id + 1), name, size, price, quantity, image: '' }));
  const orders = [
    ['Grete Saar', 'out', -4, -1, 0, 'invoice', true],
    ['Marta Tamm', 'out', -2, 0, 1, 'cash', true],
    ['Liis Kask', 'out', -1, 2, 2, 'invoice', false],
    ['Anna Pärn', 'packing', 0, 3, 3, 'cash', false],
    ['Kadi Lepp', 'ready', 1, 4, 4, 'invoice', false],
    ['Laura Oja', 'returned', -8, -5, 0, 'cash', true]
  ].map(([name, stage, start, end, index, method, paid], i) => ({
    id: 'demo-' + i, number: 1001 + i, name, stage, pickup: relative(start), due: relative(end),
    lines: [{ id: items[index].id, qty: 1, price: items[index].price }],
    email: 'klient@example.invalid', phone: '', method, paid, notes: '',
    ...(stage === 'out' || stage === 'returned' ? { issuedAt: relative(start) + 'T09:00:00Z', issuedDate: relative(start) } : {}),
    ...(stage === 'returned' ? { returnedAt: relative(end) + 'T09:00:00Z' } : {})
  }));
  return { items, orders, version: 0 };
}
