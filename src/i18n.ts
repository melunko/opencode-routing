const en = {
  title: "Routing", map: "Routing: who does what", failed: "Something went wrong", close: "esc",
  main: "Main session", scout: "Scout", planner: "Planner", worker: "Worker", heavy: "Heavy",
  mainGist: "plans and checks", scoutGist: "searches, changes nothing", plannerGist: "thinks big changes through", workerGist: "writes the code", heavyGist: "hard problems, rarely",
  choose: "choose a model", missing: "not available: {model}", off: "off",
  mainHelp: "You talk to it. It plans, hands out work and checks the results. Enter opens OpenCode's model list.",
  scoutHelp: "Searches the code and the web, changes nothing. Pick a small, fast model.",
  plannerHelp: "Thinks a large change through before it starts, changes nothing. Pick a model that reasons well.",
  workerHelp: "Writes code from a clear brief and runs the tests. Pick a good coder for everyday work.",
  heavyHelp: "Takes over the hardest problems, rarely. Pick the strongest model you have.",
  unset: "Without a model the main session does this itself.",
  missingHelp: "The provider is disconnected or no longer has this model. Until you pick another one, the main session does this itself.",
  delegate: "Hands out work", asked: "only when I ask", worth: "when it pays off", often: "whenever it can",
  askedHelp: "Helpers start only when you name one, for example: \"use the scout\".",
  worthHelp: "Large searches and changes go to helpers. Small jobs stay, because every start uses extra tokens.",
  oftenHelp: "The main session keeps its memory for decisions. More helpers start, so the whole job can cost more.",
  askHeavy: "Asks before Heavy", askHeavyHelp: "OpenCode asks for your permission each time Heavy starts. If you accept permissions automatically, it starts without a question.",
  on: "Routing", onHelp: "Switched off, OpenCode works as if this mod were not installed. Helpers that work right now stop.",
  ui: "Language", uiHelp: "The language of this mod.", automatic: "automatic", yes: "yes", no: "no", switchedOn: "on",
  stop: "stop", keys: "↑↓ select · enter change",
  pick: "{role}: pick a model", search: "Name, provider or ID", price: "$ per million tokens: in / out", none: "No model", noneHint: "the main session does this itself, a running helper stops",
  effort: "{model}: how much should it think?", standard: "Default", standardHint: "as the provider sets it", filter: "Type to search",
  empty: "Helpers have no models yet. Type /routing to pick them.", gone: "Not available: {models}. Type /routing to pick another model.",
}
export type Key = keyof typeof en
const pl: Record<Key, string> = {
  title: "Routing", map: "Routing: kto co robi", failed: "Coś poszło nie tak", close: "esc",
  main: "Główna sesja", scout: "Scout", planner: "Planner", worker: "Worker", heavy: "Heavy",
  mainGist: "planuje i sprawdza", scoutGist: "szuka, niczego nie zmienia", plannerGist: "obmyśla duże zmiany", workerGist: "pisze kod", heavyGist: "trudne problemy, rzadko",
  choose: "wybierz model", missing: "niedostępny: {model}", off: "wyłączony",
  mainHelp: "Z nią rozmawiasz. Planuje, rozdaje pracę i sprawdza wyniki. Enter otwiera listę modeli OpenCode.",
  scoutHelp: "Szuka w kodzie i w internecie, niczego nie zmienia. Wybierz mały, szybki model.",
  plannerHelp: "Obmyśla dużą zmianę, zanim się zacznie, i niczego nie zmienia. Wybierz model, który dobrze rozumuje.",
  workerHelp: "Pisze kod według jasnego zlecenia i uruchamia testy. Wybierz dobrego programistę na co dzień.",
  heavyHelp: "Przejmuje najtrudniejsze problemy, rzadko. Wybierz najmocniejszy model, jaki masz.",
  unset: "Bez modelu główna sesja robi to sama.",
  missingHelp: "Dostawca jest odłączony albo nie ma już tego modelu. Dopóki nie wybierzesz innego, główna sesja robi to sama.",
  delegate: "Rozdaje pracę", asked: "tylko na moją prośbę", worth: "gdy się opłaca", often: "kiedy tylko może",
  askedHelp: "Pomocnicy ruszają tylko wtedy, gdy ich wymienisz, na przykład: „użyj scouta”.",
  worthHelp: "Duże poszukiwania i zmiany idą do pomocników. Drobne zostają, bo każdy start zużywa dodatkowe tokeny.",
  oftenHelp: "Główna sesja oszczędza pamięć na decyzje. Pomocnicy ruszają częściej, więc całość może kosztować więcej.",
  askHeavy: "Pyta przed Heavy", askHeavyHelp: "OpenCode pyta o zgodę przy każdym starcie Heavy. Jeśli zgody akceptujesz automatycznie, rusza bez pytania.",
  on: "Routing", onHelp: "Po wyłączeniu OpenCode działa tak, jakby tego moda nie było. Pracujący pomocnicy się zatrzymają.",
  ui: "Język", uiHelp: "Język tego moda.", automatic: "automatycznie", yes: "tak", no: "nie", switchedOn: "włączony",
  stop: "zatrzymaj", keys: "↑↓ wybór · enter zmiana",
  pick: "{role}: wybierz model", search: "Nazwa, dostawca lub ID", price: "$ za milion tokenów: wejście / wyjście", none: "Bez modelu", noneHint: "główna sesja robi to sama, a pracujący pomocnik się zatrzyma",
  effort: "{model}: ile ma myśleć?", standard: "Domyślnie", standardHint: "jak ustawia dostawca", filter: "Napisz, czego szukasz",
  empty: "Pomocnicy nie mają jeszcze modeli. Wpisz /routing i je wybierz.", gone: "Niedostępne: {models}. Wpisz /routing i wybierz inny model.",
}
/** Lines kept free for the help text in a map of this width: enough for the longest one, so the dialog does not jump. */
export const helpLines = (width: number) => width < 62 ? 4 : width < 80 ? 3 : 2
export const dictionaries = { en, pl }
export type Locale = keyof typeof dictionaries
export const locale = (choice: "auto" | Locale, system = Intl.DateTimeFormat().resolvedOptions().locale): Locale => choice === "auto" ? system.toLowerCase().startsWith("pl") ? "pl" : "en" : choice
export const translator = (language: Locale) => (key: Key, values: Record<string, string> = {}) => dictionaries[language][key].replace(/\{(\w+)\}/g, (match, name: string) => values[name] ?? match)
