// Stilene som kan velges under Innstillinger → Utseende. Hver stil har egne regler i styles.css under [data-stil='…'],
// og gjelder både lyst og mørkt tema. «standard» er det opprinnelige utseendet og har ingen egne regler.
export type Stil = 'standard' | 'stram' | 'vidde' | 'grafitt' | 'skog';

/** farge, flate og kant brukes bare i forhåndsvisningen i innstillingene. */
export const STILER: { id: Stil; navn: string; om: string; farge: string; flate: string; kant: string }[] = [
  { id: 'standard', navn: 'Standard', om: 'Som Outlook, med myke hjørner og fargetonet bakgrunn', farge: '#6366f1', flate: '#ffffff', kant: '#e2e6f0' },
  { id: 'stram', navn: 'Stram', om: 'Samme farger, men tettere, små hjørner og ingen glass', farge: '#6366f1', flate: '#f8fafc', kant: '#d5dae6' },
  { id: 'vidde', navn: 'Vidde', om: 'Som ViddePDF: varm papirbakgrunn og indigo', farge: '#5b4be0', flate: '#f5f4f1', kant: '#e5e7eb' },
  { id: 'grafitt', navn: 'Grafitt', om: 'Nøytral grå med blå detaljer', farge: '#2563eb', flate: '#f4f4f5', kant: '#d4d4d8' },
  { id: 'skog', navn: 'Skog', om: 'Rolig grønn', farge: '#15803d', flate: '#f3f6f3', kant: '#d3ddd4' },
];

// Oppsettene for e-postvisningen: hvor mappene, listen og lesefeltet står. Velges uavhengig av stilen.
export type Oppsett = 'klassisk' | 'tabell' | 'enkolonne' | 'fokus';
export const OPPSETT: { id: Oppsett; navn: string; om: string }[] = [
  { id: 'klassisk', navn: 'Klassisk', om: 'Mapper, liste og lesefelt ved siden av hverandre' },
  { id: 'tabell', navn: 'Tabell', om: 'Tett liste med kolonner, lesefeltet under' },
  { id: 'enkolonne', navn: 'Én kolonne', om: 'Listen i full bredde, e-posten åpnes over hele visningen' },
  { id: 'fokus', navn: 'Fokus', om: 'Mappene bak en knapp, bredt lesefelt' },
];
