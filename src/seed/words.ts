export interface VerbForms {
  present: [string, string, string, string, string, string];
  praeteritum: [string, string, string, string, string, string];
  participle: string;
  auxiliary: 'haben' | 'sein';
}

export interface NounEntry {
  lemma: string;
  pos: 'noun';
  translation: string;
  article: 'der' | 'die' | 'das';
  plural: string;
}

export interface VerbEntry {
  lemma: string;
  pos: 'verb';
  translation: string;
  forms: VerbForms;
}

// Grammar cards are production-first: practice cards (cloze/error/transform)
// carry the expected answer plus a short reason tag. Formula cards teach: a
// short rule, a plain-language explanation (EN), an anchor example, and 2-3
// more worked examples with translations.
export type GrammarForms =
  | {
      kind: 'formula';
      topic: string;
      rule: string;
      explanation: string;
      example: string;
      examples: string[];
    }
  | {
      kind: 'cloze' | 'error' | 'transform';
      topic: string;
      prompt?: string;
      sentence: string;
      cue?: string;
      target?: string;
      answer: string;
      reason?: string;
    };

export interface GrammarEntry {
  lemma: string;
  pos: 'grammar';
  translation: string;
  forms: GrammarForms;
}

// Translation-only card (adjectives, adverbs, particles): no morphology
// demanded, just the gloss. Nouns and verbs stay 100%-complete via the gate.
export interface PlainEntry {
  lemma: string;
  pos: 'plain';
  translation: string;
}

export type WordEntry = NounEntry | VerbEntry | GrammarEntry | PlainEntry;

const p = (
  a: string, b: string, c: string, d: string, e: string, f: string,
): VerbForms['present'] => [a, b, c, d, e, f];

export const words: WordEntry[] = [
  { lemma: 'Frage', pos: 'noun', translation: 'question', article: 'die', plural: 'die Fragen' },
  { lemma: 'Antwort', pos: 'noun', translation: 'answer', article: 'die', plural: 'die Antworten' },
  { lemma: 'Aufgabe', pos: 'noun', translation: 'task, exercise', article: 'die', plural: 'die Aufgaben' },
  { lemma: 'Sprache', pos: 'noun', translation: 'language', article: 'die', plural: 'die Sprachen' },
  { lemma: 'Termin', pos: 'noun', translation: 'appointment', article: 'der', plural: 'die Termine' },
  { lemma: 'Prüfung', pos: 'noun', translation: 'exam', article: 'die', plural: 'die Prüfungen' },
  { lemma: 'Reise', pos: 'noun', translation: 'trip, journey', article: 'die', plural: 'die Reisen' },
  { lemma: 'Krankenhaus', pos: 'noun', translation: 'hospital', article: 'das', plural: 'die Krankenhäuser' },
  { lemma: 'Arzt', pos: 'noun', translation: 'doctor', article: 'der', plural: 'die Ärzte' },
  { lemma: 'Meinung', pos: 'noun', translation: 'opinion', article: 'die', plural: 'die Meinungen' },
  { lemma: 'Erfahrung', pos: 'noun', translation: 'experience', article: 'die', plural: 'die Erfahrungen' },
  { lemma: 'Beruf', pos: 'noun', translation: 'profession', article: 'der', plural: 'die Berufe' },
  { lemma: 'Miete', pos: 'noun', translation: 'rent', article: 'die', plural: 'die Mieten' },
  { lemma: 'Woche', pos: 'noun', translation: 'week', article: 'die', plural: 'die Wochen' },
  { lemma: 'Monat', pos: 'noun', translation: 'month', article: 'der', plural: 'die Monate' },
  { lemma: 'Jahr', pos: 'noun', translation: 'year', article: 'das', plural: 'die Jahre' },
  { lemma: 'Zeit', pos: 'noun', translation: 'time', article: 'die', plural: 'die Zeiten' },
  { lemma: 'Problem', pos: 'noun', translation: 'problem', article: 'das', plural: 'die Probleme' },
  { lemma: 'Firma', pos: 'noun', translation: 'company', article: 'die', plural: 'die Firmen' },
  { lemma: 'Kollege', pos: 'noun', translation: 'colleague', article: 'der', plural: 'die Kollegen' },
  { lemma: 'Nachricht', pos: 'noun', translation: 'message, news', article: 'die', plural: 'die Nachrichten' },
  { lemma: 'Gespräch', pos: 'noun', translation: 'conversation', article: 'das', plural: 'die Gespräche' },
  { lemma: 'Übung', pos: 'noun', translation: 'exercise', article: 'die', plural: 'die Übungen' },
  { lemma: 'Fehler', pos: 'noun', translation: 'mistake', article: 'der', plural: 'die Fehler' },
  { lemma: 'Möglichkeit', pos: 'noun', translation: 'possibility', article: 'die', plural: 'die Möglichkeiten' },
  { lemma: 'Thema', pos: 'noun', translation: 'topic', article: 'das', plural: 'die Themen' },

  {
    lemma: 'sein', pos: 'verb', translation: 'to be',
    forms: { present: p('bin', 'bist', 'ist', 'sind', 'seid', 'sind'), praeteritum: p('war', 'warst', 'war', 'waren', 'wart', 'waren'), participle: 'gewesen', auxiliary: 'sein' },
  },
  {
    lemma: 'haben', pos: 'verb', translation: 'to have',
    forms: { present: p('habe', 'hast', 'hat', 'haben', 'habt', 'haben'), praeteritum: p('hatte', 'hattest', 'hatte', 'hatten', 'hattet', 'hatten'), participle: 'gehabt', auxiliary: 'haben' },
  },
  {
    lemma: 'werden', pos: 'verb', translation: 'to become',
    forms: { present: p('werde', 'wirst', 'wird', 'werden', 'werdet', 'werden'), praeteritum: p('wurde', 'wurdest', 'wurde', 'wurden', 'wurdet', 'wurden'), participle: 'geworden', auxiliary: 'sein' },
  },
  {
    lemma: 'können', pos: 'verb', translation: 'can, to be able',
    forms: { present: p('kann', 'kannst', 'kann', 'können', 'könnt', 'können'), praeteritum: p('konnte', 'konntest', 'konnte', 'konnten', 'konntet', 'konnten'), participle: 'gekonnt', auxiliary: 'haben' },
  },
  {
    lemma: 'müssen', pos: 'verb', translation: 'must, to have to',
    forms: { present: p('muss', 'musst', 'muss', 'müssen', 'müsst', 'müssen'), praeteritum: p('musste', 'musstest', 'musste', 'mussten', 'musstet', 'mussten'), participle: 'gemusst', auxiliary: 'haben' },
  },
  {
    lemma: 'machen', pos: 'verb', translation: 'to do, to make',
    forms: { present: p('mache', 'machst', 'macht', 'machen', 'macht', 'machen'), praeteritum: p('machte', 'machtest', 'machte', 'machten', 'machtet', 'machten'), participle: 'gemacht', auxiliary: 'haben' },
  },
  {
    lemma: 'gehen', pos: 'verb', translation: 'to go',
    forms: { present: p('gehe', 'gehst', 'geht', 'gehen', 'geht', 'gehen'), praeteritum: p('ging', 'gingst', 'ging', 'gingen', 'gingt', 'gingen'), participle: 'gegangen', auxiliary: 'sein' },
  },
  {
    lemma: 'kommen', pos: 'verb', translation: 'to come',
    forms: { present: p('komme', 'kommst', 'kommt', 'kommen', 'kommt', 'kommen'), praeteritum: p('kam', 'kamst', 'kam', 'kamen', 'kamt', 'kamen'), participle: 'gekommen', auxiliary: 'sein' },
  },
  {
    lemma: 'sehen', pos: 'verb', translation: 'to see',
    forms: { present: p('sehe', 'siehst', 'sieht', 'sehen', 'seht', 'sehen'), praeteritum: p('sah', 'sahst', 'sah', 'sahen', 'saht', 'sahen'), participle: 'gesehen', auxiliary: 'haben' },
  },
  {
    lemma: 'wissen', pos: 'verb', translation: 'to know (a fact)',
    forms: { present: p('weiß', 'weißt', 'weiß', 'wissen', 'wisst', 'wissen'), praeteritum: p('wusste', 'wusstest', 'wusste', 'wussten', 'wusstet', 'wussten'), participle: 'gewusst', auxiliary: 'haben' },
  },
  {
    lemma: 'denken', pos: 'verb', translation: 'to think',
    forms: { present: p('denke', 'denkst', 'denkt', 'denken', 'denkt', 'denken'), praeteritum: p('dachte', 'dachtest', 'dachte', 'dachten', 'dachtet', 'dachten'), participle: 'gedacht', auxiliary: 'haben' },
  },
  {
    lemma: 'sprechen', pos: 'verb', translation: 'to speak',
    forms: { present: p('spreche', 'sprichst', 'spricht', 'sprechen', 'sprecht', 'sprechen'), praeteritum: p('sprach', 'sprachst', 'sprach', 'sprachen', 'spracht', 'sprachen'), participle: 'gesprochen', auxiliary: 'haben' },
  },
  {
    lemma: 'lernen', pos: 'verb', translation: 'to learn',
    forms: { present: p('lerne', 'lernst', 'lernt', 'lernen', 'lernt', 'lernen'), praeteritum: p('lernte', 'lerntest', 'lernte', 'lernten', 'lerntet', 'lernten'), participle: 'gelernt', auxiliary: 'haben' },
  },
  {
    lemma: 'brauchen', pos: 'verb', translation: 'to need',
    forms: { present: p('brauche', 'brauchst', 'braucht', 'brauchen', 'braucht', 'brauchen'), praeteritum: p('brauchte', 'brauchtest', 'brauchte', 'brauchten', 'brauchtet', 'brauchten'), participle: 'gebraucht', auxiliary: 'haben' },
  },
  {
    lemma: 'nehmen', pos: 'verb', translation: 'to take',
    forms: { present: p('nehme', 'nimmst', 'nimmt', 'nehmen', 'nehmt', 'nehmen'), praeteritum: p('nahm', 'nahmst', 'nahm', 'nahmen', 'nahmt', 'nahmen'), participle: 'genommen', auxiliary: 'haben' },
  },
  {
    lemma: 'geben', pos: 'verb', translation: 'to give',
    forms: { present: p('gebe', 'gibst', 'gibt', 'geben', 'gebt', 'geben'), praeteritum: p('gab', 'gabst', 'gab', 'gaben', 'gabt', 'gaben'), participle: 'gegeben', auxiliary: 'haben' },
  },
  {
    lemma: 'finden', pos: 'verb', translation: 'to find',
    forms: { present: p('finde', 'findest', 'findet', 'finden', 'findet', 'finden'), praeteritum: p('fand', 'fandst', 'fand', 'fanden', 'fandet', 'fanden'), participle: 'gefunden', auxiliary: 'haben' },
  },
  {
    lemma: 'bleiben', pos: 'verb', translation: 'to stay',
    forms: { present: p('bleibe', 'bleibst', 'bleibt', 'bleiben', 'bleibt', 'bleiben'), praeteritum: p('blieb', 'bliebst', 'blieb', 'blieben', 'bliebt', 'blieben'), participle: 'geblieben', auxiliary: 'sein' },
  },
  {
    lemma: 'arbeiten', pos: 'verb', translation: 'to work',
    forms: { present: p('arbeite', 'arbeitest', 'arbeitet', 'arbeiten', 'arbeitet', 'arbeiten'), praeteritum: p('arbeitete', 'arbeitetest', 'arbeitete', 'arbeiteten', 'arbeitetet', 'arbeiteten'), participle: 'gearbeitet', auxiliary: 'haben' },
  },
  {
    lemma: 'fragen', pos: 'verb', translation: 'to ask',
    forms: { present: p('frage', 'fragst', 'fragt', 'fragen', 'fragt', 'fragen'), praeteritum: p('fragte', 'fragtest', 'fragte', 'fragten', 'fragtet', 'fragten'), participle: 'gefragt', auxiliary: 'haben' },
  },
];