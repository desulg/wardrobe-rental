# Kostüümirendi haldus

Eestikeelne töölaud ühe kostüümirendi haldaja jaoks. Tellimused, kiire tagastus, kliendi kontakt, makseseis ning ladu koos esemete väljastamisajalooga.

## Kohalik kasutus

- Node.js 24.
- `npm run demo` avab aadressil http://127.0.0.1:4173 demolehe. Sisselogimisvorm on täidetud, andmed on väljamõeldud ja muudatused kaovad taaskäivitamisel.
- Tegelikuks kohalikuks kasutuseks kopeeri `.env.example` faili `.env.local` ja sea `RENTAL_ADMIN_EMAIL`, vähemalt 16 tähemärgiga unikaalne `RENTAL_ADMIN_PASSWORD` ning juhuslik vähemalt 32 tähemärgiga `RENTAL_SESSION_SECRET`. Käivita `npm run dev`. Kohalikud andmed on kaustas `.data/`. Lisa see oma privaatsetesse varukoopiatesse.
- `npm test` kontrollib tellimuse olekuid, laoseisu ja ligipääsu.

## Avaldamine

Vercelis sea samad konto ja seansi keskkonnamuutujad ning ühenda rakendusele eraldi privaatne Vercel Blob, mis lisab `BLOB_READ_WRITE_TOKEN` ühenduse. Verceli keskkonnas jääb sisselogimine suletuks, kuni konto ja andmebaas on seadistatud. Lisa Verceli projektile soovitud domeen ning kopeeri Verceli pakutud CNAME domeeni DNSi.

Ühele tellimusele saab lisada mitu eset. Uus tellimus läheb pakkimise järjekorda. Väljastamisel kontrollitakse, kas kõik esemed on laos, ja tagastamisel vabastatakse kõik tellimuse esemed korraga. Ladu näitab füüsiliselt kohal olevat kogust, sealhulgas pakitud esemeid. Broneeringu salvestamisel kontrollitakse kuupäevade kattumist. Ühe kuupäeva väljastus ja tagastus arvestatakse kattuvaks.

Tellimuse „Ava e-kiri” ja „Ava SMS” nupud avavad eeltäidetud sõnumi seadme rakenduses. Saatmise kinnitab haldaja oma rakenduses. Rakendusest otse saatmiseks on võimalik lisada [Resend](https://resend.com/pricing) (kinnitatud saatjadomeen ja API-võti) või [Twilio](https://www.twilio.com/en-us/sms/pricing/ee) (konto, saatja ja API võti, tasu iga segmendi eest).
