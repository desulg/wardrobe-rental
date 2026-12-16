const date = new Intl.DateTimeFormat('et', {
  day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/Tallinn'
});

export function orderMessage(order, kind) {
  const number = '#' + order.number;
  const pickup = date.format(new Date(order.pickup));
  const due = date.format(new Date(order.due));
  const messages = {
    confirmation: [
      'Broneering kinnitatud',
      `Sinu Kostüümirendi broneering ${number} on kinnitatud. Väljastus: ${pickup}. Tagastus: ${due}. Anname teada, kui tellimus on väljastamiseks valmis.`
    ],
    confirmedReady: [
      'Broneering kinnitatud ja valmis väljastamiseks',
      `Sinu Kostüümirendi broneering ${number} on kinnitatud ja valmis väljastamiseks. Väljastus: ${pickup}. Tagastus: ${due}.`
    ],
    ready: [
      'Tellimus on väljastamiseks valmis',
      `Sinu Kostüümirendi tellimus ${number} on valmis väljastamiseks. Väljastus: ${pickup}. Tagastus: ${due}.`
    ],
    return: [
      'Tagastuse meeldetuletus',
      `Tuletame meelde, et Kostüümirendi tellimuse ${number} tagastustähtaeg on ${due}.`
    ],
    returned: [
      'Tellimus tagastatud',
      `Sinu Kostüümirendi tellimus ${number} on tagastatud. Aitäh!`
    ]
  };
  const [subject, text] = messages[kind];
  return { subject: subject + ' ' + number, text: `Tere, ${order.name}!\n\n${text}\n\nKostüümirent` };
}
