# Ritmo

**Et operativsystem for hverdagen.** Mat, trening, planer og hjem på ett sted, slik at de kan ta hensyn til hverandre.

Jeg lager Ritmo fordi jeg hadde for mye å holde styr på. Jeg visste ikke hva jeg hadde i skapene, mat tok for mye tid, og løping, tennis og styrke skulle få plass i samme uke.

> **Status:** Appen er under utvikling og kjører i testmiljø med oppdiktede data. [Nett-CV-en min](https://tharusanjulian.no) er bygget i samme kodebase og er i produksjon. Koden er privat, så dette repoet viser hva Ritmo gjør, hvordan det er bygget og noen av testene.

## Skjermbilder

Bildene er tatt fra en lokal kjøring med oppdiktede demodata.

| Plan | Mat |
|---|---|
| ![Plan: ukens avtaler, måltider og økter](screenshots/plan-desktop.png) | ![Mat: matlageret med varer som snart går ut](screenshots/mat-desktop.png) |
| **Øvelsesbibliotek** | **Øvelsesguide** |
| ![Øvelsesbiblioteket med søk og muskelkart](screenshots/ovelser-desktop.png) | ![Øvelsesguide for knebøy med 3D-modell](screenshots/guide-desktop.png) |

På mobil:

<p>
  <img src="screenshots/plan-mobil.png" alt="Plan på mobil" width="190">
  <img src="screenshots/mat-mobil.png" alt="Mat på mobil" width="190">
  <img src="screenshots/ovelser-mobil.png" alt="Øvelsesbiblioteket på mobil" width="190">
  <img src="screenshots/guide-mobil.png" alt="Øvelsesguide på mobil" width="190">
</p>

## Slik henger det sammen

| Del | Hva den gjør |
|---|---|
| **Plan** | Samler avtaler, måltider og trening i samme uke |
| **Mat** | Holder oversikt over matlageret, planlegger måltider og finner ut hva som mangler |
| **Trening** | Programmer, øktlogging, øvelsesguider og forslag til neste økt |
| **Hjem** | Rom, oppbevaring, ting og planter |

Delene deler data. Har du sovet dårlig, kan planen foreslå å flytte dagens økt. Går maten snart ut på dato, løftes måltidene som bruker den.

## Ritmo Trening

Treningsdelen er den mest gjennomarbeidede, og den jeg vil utvikle til et eget produkt for nybegynnere: hva skal jeg gjøre, hvordan gjør jeg det, og hva gjør jeg neste gang?

- **Kom i gang:** tre ferdige programmer som kan tilpasses
- **Se bevegelsen:** 47 øvelser med animerte guider, beskrivelser og oversikt over musklene
- **Bytt øvelse:** alternativer til fem av øvelsene når utstyret mangler, med forskjellene forklart
- **Logg økten:** sett, repetisjoner, vekt og pauser
- **Gå videre:** forslag til neste økt ut fra de to siste, og et hint når en roligere uke kan være lurt

Forslagene følger faste regler og er ikke medisinske råd. Øvelsesguidene er ikke faglig kvalitetssikret ennå.

## Prinsipper

- **Appen foreslår, du bestemmer.** Ingen forslag lagres uten et ja.
- **Alt fungerer uten språkmodell.** AI er valgfritt og avslått som standard.
- **Dataene er dine.** Tilgangen styres i databasen, og du kan eksportere det du har lagt inn.

## Arkitektur

```mermaid
graph LR
    A[Nettleser] --> B[Next.js]
    B -->|brukerens token| C[FastAPI]
    C -->|samme token| D[(Supabase / Postgres med RLS)]
```

API-et sender brukerens eget token videre, så Postgres avgjør hvem som ser hva. En feil i API-et skal ikke alene kunne vise andres data.

Alle delene ligger i én kodebase og deler innlogging, database og tester. Derfor er Ritmo Trening en del av Ritmo, ikke en egen app.

## Kvalitet

- Over 5 000 automatiske tester: enhet, API, database og nettleser
- [Tre av nettlesertestene](e2e/) ligger i dette repoet
- Egne tester for at én bruker ikke får tilgang til en annens data
- CI med typesjekk, tilgjengelighetstester, sårbarhetssjekk og søk etter hemmeligheter

## Teknologi

Next.js, React, TypeScript, Three.js, Python, FastAPI, Supabase/Postgres, Terraform, Vercel, GitHub Actions, Playwright

## Hvordan jeg jobber

Jeg utvikler Ritmo alene, med Claude Code og Codex som verktøy. Jeg bestemmer krav, arkitektur og hva som slippes inn, og testene er sikkerhetsnettet.

## Neste steg

Teste treningsdelen med nybegynnere, rette det de stopper opp ved, og få øvelsesguidene vurdert av en fagperson.
