# Plot Studio

Pretvara Elegoo Neptune 4 Plus (ili drugi štampač sa Klipperom i Moonrakerom) u ploter. Ubaciš sliku, izabereš stil, stegneš olovku i pritisneš **Crtaj**. Radi na Windowsu i Androidu.

## Instalacija

Preuzmi sa strane [Releases](https://git.nnstdios.com/Trowe/plot_studio/releases):

- **Windows:** `PlotStudio-Setup-*.exe`. Program nije plaćeno potpisan, pa Windows može da pita: *Više informacija → Ipak pokreni*.
- **Android 7 ili noviji:** `PlotStudio-*.apk`. Prvi put telefon traži dozvolu za instalaciju iz pregledača.

Kad izađe nova verzija, u aplikaciji se pojavi dugme **Ažuriraj**. Na Windowsu se aplikacija sama zatvori, ažurira i otvori. Na Androidu se ažurira, pa stigne obaveštenje na koje dodirneš da se otvori, jer Android ne dozvoljava aplikaciji da se sama otvori.

## Šta ume

- Fotografija postaje crtež u 8 stilova: skica, šrafura, talasi, spirala, jedna linija, konture, crtež i obris
- Tekst, gotovi oblici, SVG i G-code; isecanje, gumica i sačuvani crteži
- Preseti brzine: Fino, Normalno, Brzo, Turbo i Svoje, uz tempo i pritisak koji se menjaju dok crta
- Pena stalno zalepljena u uglu stola za podešavanje visine i razmazivanje kapi
- Merenje neravnina stola, pauza i nastavak, kamera, prikaz istog crtanja na telefonu i računaru
- Na telefonu crtanje teče i kad se ekran ugasi

## Pena u uglu

Zalepi parče EVA pene (bar 3 × 3 cm) u prednji desni ugao. Home joj ne smeta, jer glava tada ide 10 mm iznad stola, a pri merenju neravnina aplikacija taj deo stola sama preskače. **Olovka mora biti podignuta ili izvađena pre svakog Home-a.**

## Razvoj

```
npm install
npm run dev              # u pregledaču; ?host=ADRESA bira štampač
npm test
npm run desktop          # Electron
npm run desktop:setup    # Windows instaler u release/
npm run android:sync && cd android && ./gradlew assembleRelease
```

`node test/fake.ts 7300 20` pokreće lažni štampač na `127.0.0.1:7300`, da se sve proba bez pravog.
Test `flow-java` vozi Android kod na računaru; pre njega pokreni `gradlew compileDebugUnitTestJavaWithJavac`.

| Folder | Šta je |
| --- | --- |
| `src/core` | geometrija, stilovi, upravljanje štampačem, vođenje posla |
| `src/ui` | ekran (React, shadcn) |
| `desktop` | Electron |
| `android` | Capacitor i Java: servis za crtanje i ažuriranje |

## Novo izdanje

```
npm run release
```

Podigne verziju, napravi oznaku `vX.Y.Z` i pošalje je na git. Server tada napravi Windows instaler i APK i objavi ih zajedno (oko 10 minuta). Za veći skok pokreni `npm version minor` pa `git push --follow-tags`. Isto radi i dugme *New release* na sajtu, uz oznaku oblika `v1.2.3`. Običan push ne pravi ništa.

APK mora uvek biti potpisan istim ključem. U [Settings → Actions → Secrets](https://git.nnstdios.com/Trowe/plot_studio/settings/actions/secrets) moraju da stoje:

- `KEYSTORE_BASE64`: sadržaj keystore fajla u base64
- `KEYSTORE_PASSWORD`: lozinka

Bez njih se izdanje ne objavljuje. Ključ se čuva u `kljuc/`, van gita. **Napravi rezervnu kopiju:** bez njega telefon ne prihvata nove verzije preko stare.

Za probu ažuriranja napravi instaler sa `-c.extraMetadata.probniIzvor=http://127.0.0.1:PORT` i na tom portu posluži novije izdanje.
