# Plot Studio

Pretvara Elegoo Neptune 4 Plus (ili drugi štampač sa Klipperom i Moonrakerom) u ploter. Ubaciš sliku, izabereš stil, stegneš olovku i pritisneš **Crtaj**. Radi na Windowsu i Androidu.

1. [Šta ti treba](#šta-ti-treba)
2. [Odštampaj držač](#1-odštampaj-držač)
3. [Namesti držač](#2-namesti-držač)
4. [Instaliraj aplikaciju](#3-instaliraj-aplikaciju)
5. [Prvi crtež](#4-prvi-crtež)
6. [Kad nešto ne valja](#kad-nešto-ne-valja)

> **Na čemu je provereno:** Neptune 4 Plus sa Type-C glavom, Eddy senzorom i M3 držačem odavde. Na drugom štampaču proveri mere držača i prvi put crtaj sa rukom na dugmetu **Hitno stani**.

## Šta ti treba

- Štampač sa Klipperom, na istoj mreži kao telefon ili računar
- Odštampan držač i jedan **M3 × 16 mm** šraf. Matica ne mora. Šraf od 12 mm je dovoljan samo za marker deblji od 10 mm
- Marker ili olovka debljine **8 do 11,5 mm**. Tanju hemijsku omotaj trakom do 8 mm
- Parče EVA pene, bar 3 × 3 cm, i obična papirna lepljiva traka
- Papir A5, A4, Letter ili svoj format

## 1. Odštampaj držač

Osnova je **[Neptune 4 Pen Plotter](https://www.printables.com/model/805521-neptune-4-pen-plotter)** sa Printables-a, fajl `pen mount V7.stl`. Model nije moj i zato nije u ovom repou: skini ga sa te strane.

**Imaš M5 šraf?** Odštampaj original i preskoči na [korak 2](#2-namesti-držač).

**Imaš samo M3?** Skripta [`holder/make_holder_M3.py`](holder/make_holder_M3.py) ga prepravi. Dodaje i V-žleb, pa marker uvek stoji pravo. Treba ti [Python](https://www.python.org/downloads/):

```
pip install trimesh numpy shapely manifold3d scipy networkx
python holder/make_holder_M3.py "pen mount V7.stl" drzac.stl drzac_za_stampu.stl
```

Na kraj dodaj `--matica` ako imaš M3 maticu: tada dobiješ i žleb za nju. Bez toga šraf sam seče navoj u plastici.

U slicer ubaci **`drzac_za_stampu.stl`**:

| Podešavanje | Vrednost |
| --- | --- |
| Materijal | PETG ili PLA |
| Sloj | 0,2 mm |
| Zidovi | 4 |
| Ispuna | 40 % |
| Podrška | ne treba |
| Položaj | ne okreći, već je okrenut kako treba |

## 2. Namesti držač

1. Bez matice: zavrni M3 šraf u prazan držač **polako**, malo napred pa malo nazad, da napravi navoj. Izvadi ga. Sa maticom: gurni maticu u žleb.
2. Isključi štampač i sačekaj da se dizna ohladi.
3. Zakači držač na glavu njenim šrafom. Držač ide 33,5 mm ispod sredine tog šrafa, pa od šrafa do vrha dizne mora da bude **više od 36 mm**.
4. Pogledaj sa strane: **nijedan deo držača ne sme biti niži od dizne ni od senzora.** Ako jeste, ne pali štampač sa njim.
5. Rukom polako prevuci glavu skroz levo, desno, napred i nazad. Držač i kablovi ne smeju nigde da zapnu.
6. Olovku još ne stavljaj.

U konfiguraciji štampača ne treba ništa da menjaš.

## 3. Instaliraj aplikaciju

Preuzmi sa [Releases](https://git.nnstdios.com/Trowe/plot_studio/releases) (ista izdanja od verzije 1.1.0 stoje i na [GitHub-u](https://github.com/Trowee/plot_studio/releases)):

- **Windows:** `PlotStudio-Setup-*.exe`. Program nije plaćeno potpisan, pa Windows može da pita: *Više informacija → Ipak pokreni*.
- **Android 7 ili noviji:** `PlotStudio-*.apk`. Prvi put telefon traži dozvolu za instalaciju iz pregledača.

Otvori aplikaciju, pritisni **Poveži štampač** i upiši njegovu IP adresu. Piše na ekranu štampača, u podešavanjima mreže. Aplikacija je pamti, a menja se u podešavanjima.

Kad izađe nova verzija, pojavi se dugme **Ažuriraj**. Na Windowsu se aplikacija sama zatvori, ažurira i otvori. Na Androidu na kraju stigne obaveštenje na koje dodirneš, jer Android ne dozvoljava aplikaciji da se sama otvori.

## 4. Prvi crtež

Otvori **Štampač** i idi redom. Aplikacija otvara korak po korak.

1. **Home.** Sto prazan, olovka izvađena. Ostavi uključeno **Izmeri i neravnine stola** i pritisni **Home bez olovke**. Merenje radiš samo prvi put.
2. **Pena u uglu.** Zalepi penu u prednji desni ugao stola, tu ostaje stalno. Pritisni **Spusti glavu**, stegni olovku tako da vrh dodirne sto, dovedi vrh iznad sredine pene i pritisni **Zapamti penu ovde**.
3. **Papir.** Zalepi papir trakom na sva četiri ugla. Dovedi vrh iznad donjeg levog ugla i pritisni **Zapamti ugao papira**. Ako olovka vuče po papiru, pritisni **Podigni olovku**.
4. **Olovka.** Pritisni **Idi na penu**, popusti olovku, pusti je da vrh tek dodirne penu i stegni. Pritisni **Stegnuta je**, pa **Proba**. Ako crtica bledi, povećaj **Pritisak olovke**.
5. **Crtanje.** U delu **Crtež** dodaj sliku i izaberi stil. Vrati se na **Štampač**, pritisni **Pokaži okvir bez crtanja** da vidiš gde će crtež stati, pa **Crtaj**.

Dok crta možeš da menjaš tempo i pritisak ili da pauziraš. Kad završi, olovka se digne bar 10 cm. Za sledeći crtež samo promeni papir. Home ti ponovo treba tek kad se štampač ugasi, restartuje ili mu se ugase motori.

### Home sa stegnutom olovkom

Vrh olovke je oko 6 mm niži od dizne, a senzor visinu meri skoro na samom stolu. Zato **običan Home sa stegnutom olovkom udara u sto**, koliko god da se glava pre toga digne.

Dugme **Home sa stegnutom olovkom** digne glavu 5 cm i ode skroz desno, da olovka visi van stola. Tu stane i pita te da pogledaš, pa se spusti tek kad potvrdiš. Potrebni su Eddy senzor i ova dva reda u `printer.cfg`:

```
[force_move]
enable_force_move: true
```

Ovo još nije isprobano na pravom štampaču. Prvi put gledaj i drži ruku na **Hitno stani**.

### Pre obične 3D štampe

Izvadi olovku, skini držač i penu, pa restartuj štampač. Crteže za ploter ne puštaj kao obične poslove iz Fluidd-a: uvek ih otvori u aplikaciji.

## Šta ume

- **27 stilova.** Za portrete kreni od **Najlepši miks**: čiste konture, brada i obrve dlaka po dlaka, senka samo gde treba. Tu su i skica, gravura, talasi, spirala, jedna linija, lavirint, goblen, slika od tvog teksta i drugi. Svaki ima svoja podešavanja
- **Samo lik:** jednim dodirom skloni pozadinu. Radi na uređaju, slika nikud ne ide
- **Tekst**, latinica i ćirilica, i gotovi oblici
- **Crtanje rukom** mišem, prstom ili olovkom, sa gumicom i ogledalom, i preko fotografije
- SVG i G-code, isecanje, okretanje, sačuvani crteži
- Brzine Fino, Normalno, Brzo, Turbo i Svoje
- Pauza i nastavak, kamera, isto crtanje vidljivo na telefonu i računaru
- Na telefonu crtanje teče i kad se ekran ugasi

## Kad nešto ne valja

| Šta se dešava | Šta da uradiš |
| --- | --- |
| Olovka ne dodiruje papir | Korak **Olovka** ponovo, pa povećaj pritisak po 0,1 mm |
| Negde piše, a negde ne | Izvadi olovku i uradi Home sa uključenim **Izmeri i neravnine stola** |
| Vuče liniju kad ne treba | Smanji pritisak, ili u podešavanjima povećaj **Podizanje olovke** |
| Ostaju kapi na početku linije | U podešavanjima uključi **Crtica pre crtanja** i uzmi brzinu **Brzo** |
| Papir se pomera | Zalepi ga i po sredini ivica, pa smanji pritisak |
| Crtež ide preko ivice | Ponovo zapamti ugao papira i proveri veličinu papira |
| Linije drhte | Dotegni šraf držača i uzmi brzinu **Fino** |
| Piše da nema Home-a | Ugasili su se motori ili se štampač restartovao. Uradi Home ponovo |
| **Najlepši miks** ne vidi lice | Uzmi sliku gde je lice okrenuto ka kameri i veće, ili izaberi **Portret** |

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
| `src/core` | geometrija, stilovi, tekst, upravljanje štampačem, vođenje posla |
| `src/ui` | ekran (React, shadcn) |
| `desktop` | Electron |
| `holder` | skripta za M3 držač |
| `android` | Capacitor i Java: servis za crtanje i ažuriranje |

## Novo izdanje

```
npm run release
```

Podigne verziju, napravi oznaku `vX.Y.Z` i pošalje je na git. Server tada napravi Windows instaler i APK i objavi ih zajedno (oko 10 minuta). Za veći skok pokreni `npm version minor` pa `git push --follow-tags`. Isto radi i dugme *New release* na sajtu, uz oznaku oblika `v1.2.3`. Običan push ne pravi ništa.

APK mora uvek biti potpisan istim ključem. U [Settings → Actions → Secrets](https://git.nnstdios.com/Trowe/plot_studio/settings/actions/secrets) moraju da stoje:

- `KEYSTORE_BASE64`: sadržaj keystore fajla u base64
- `KEYSTORE_PASSWORD`: lozinka

Bez ta dva se izdanje ne objavljuje. Ključ se čuva u `kljuc/`, van gita. **Napravi rezervnu kopiju:** bez njega telefon ne prihvata nove verzije preko stare.

### Izdanja na GitHub-u

Kod na [GitHub](https://github.com/Trowee/plot_studio) nosi push mirror iz Forgejo-a. Mirror ne prenosi izdanja, pa to na kraju radi posao `github` iz [`izdanje.yaml`](.forgejo/workflows/izdanje.yaml). Treba mu tajna `GH_MIRROR_TOKEN`: GitHub *fine-grained* token samo za taj repo, sa dozvolom **Contents: Read and write**. Bez nje se izdanje objavi samo na Forgejo-u.

Za probu ažuriranja napravi instaler sa `-c.extraMetadata.probniIzvor=http://127.0.0.1:PORT` i na tom portu posluži novije izdanje.

## Zasluge

- Držač: autor modela [Neptune 4 Pen Plotter](https://www.printables.com/model/805521-neptune-4-pen-plotter)
- Prepoznavanje lika i lica: [MediaPipe](https://github.com/google-ai-edge/mediapipe), Apache-2.0
