# Utvalgte nettlesertester

Dette er tre av Playwright-testene i Ritmo, kopiert uendret fra den private kodebasen. De er her for å vise hvordan jeg tester, og **kan ikke kjøres alene**, fordi de trenger appen, API-et og en lokal database.

| Test | Hva den passer på |
|---|---|
| [`food-consumption.spec.ts`](food-consumption.spec.ts) | At et måltid trekker riktig mengde fra matlageret, også når noe mangler, og at det kan rettes og angres |
| [`starter-programs.spec.ts`](starter-programs.spec.ts) | At en ny bruker kan starte med et ferdig treningsprogram og endre det |
| [`accessibility-food.spec.ts`](accessibility-food.spec.ts) | At matsidene følger WCAG 2.2 A/AA-reglene axe kan sjekke, og kan brukes med tastatur på små skjermer |

Alle brukere og data er oppdiktede. Testene kjører bare mot en lokal database som slettes etterpå.
