/**
 * Formularz "Wizyta duszpasterska" (kolęda) -> Google Sheets
 *
 * Osobny arkusz i osobny skrypt, niezależne od formularzy Zespołu Charytatywnego.
 *
 * 1. W nowym arkuszu: Rozszerzenia -> Apps Script, wklej ten kod, zapisz
 *    i uruchom funkcję setup (zakładki, nagłówki, formatowanie). Można ją uruchamiać
 *    ponownie: dopisze brakujące kolumny na końcu i nie ruszy istniejących danych.
 *    Google poprosi o zgodę na dostęp do arkuszy, Dokumentów i Dysku: skrypt tworzy
 *    listy wizyt (Dokumenty Google) w folderze na Dysku.
 * 2. Wdróż -> Nowe wdrożenie -> Aplikacja internetowa
 *    Wykonaj jako: Ja, Kto ma dostęp: Każdy.
 *    Adres /exec trzeba wpisać w app.js jako KOLEDA_URL.
 *    Po każdej zmianie kodu: Wdróż -> Zarządzaj wdrożeniami -> Edytuj (ołówek)
 *    -> Wersja: Nowa wersja -> Wdróż. Adres /exec zostaje ten sam.
 *
 * Nowy rok bez zmiany kodu: w zakładce "Ustawienia" wpisz nowy rok (np. 2027/28)
 * i nowy termin. Formularz pokaże nowy rok, a zgłoszenia zaczną trafiać do nowej
 * zakładki "Zgłoszenia 2027/28" (powstaje sama). Poprzednie lata zostają w swoich zakładkach.
 * Po dniu z pola "Zgłoszenia do" formularz przestaje przyjmować zgłoszenia.
 *
 * Księża: w zakładce "Ustawienia" w kolumnie "Księża" (E) wpisuje się kapłanów, jeden pod
 * drugim. W kolumnie "Ksiądz" przy zgłoszeniu wybiera się kapłana z tej listy.
 *
 * "Sprawdź termin": po podaniu adresu strona pokazuje "Data wizyty", "Godzina wizyty" i "Ksiądz",
 * gdy Status = "Zaplanowane" (albo informację, że wizyta już się odbyła). W każdym innym
 * przypadku pokazuje ogólne dni odwiedzin budynku z zakładki "Podział kolędy" (jeśli są) oraz
 * informację, czy pod tym adresem jest zgłoszenie (odwołane się nie liczą). Widzi to każdy, kto
 * wpisze adres (decyzja parafii). Imiona, telefony i uwagi nie opuszczają arkusza.
 *
 * Listy wizyt dla księży: w arkuszu menu "Kolęda" -> "Listy wizyt na dzień…". Po wybraniu dnia
 * w folderze na Dysku (link w "Ustawieniach") powstaje Dokument Google: osobna strona dla
 * każdego księdza, wizyty według godziny, mapa z trasą i link do trasy w Google Maps.
 * Wizyty bez godziny są ułożone w kolejności trasy pieszej (Google Maps). Listy widzą tylko
 * osoby, którym udostępni się folder; na stronie internetowej ich nie ma.
 *
 * Arkusze księży: w "Ustawieniach" obok każdego księdza wpisz jego konto Google, w zakładce
 * "Podział kolędy" (stały zestaw budynków) wybierz z listy księdza przy każdym budynku, potem
 * menu "Kolęda" -> "Arkusze księży: utwórz / odśwież".
 * Obok księdza są dwie kolumny na daty odwiedzin budynku: dopołudniowych (9–14) i popołudniowych (16–21).
 * Te daty widać na stronie w "Sprawdź termin", dopóki mieszkanie nie ma własnego terminu.
 * Każdy ksiądz dostaje osobny arkusz Google tylko ze swoimi zgłoszeniami, udostępniony tylko
 * jemu (folder z tymi arkuszami zostaw nieudostępniony). Ksiądz wpisuje datę, godzinę, status
 * i uwagi; po każdej jego zmianie (i co 10 minut) trafiają one do zakładki zgłoszeń, a zmiany
 * kancelarii i nowe zgłoszenia do arkuszy księży. Przycisk naciska właściciel arkusza (to jego
 * konto tworzy pliki).
 * Godziny: ksiądz wybiera godzinę (lista 08:00–22:00 co 15 minut, można też wpisać np. 9.30)
 * i czas wizyty (15–120 min). Kolejne mieszkania tego dnia bez godziny dostają ją same, po kolei:
 * poprzednia godzina + czas wizyty (szare w arkuszu księdza). Godzina wpisana ręcznie nie zmienia
 * się sama i od niej liczą się następne; wyliczone przesuwają się, gdy zmieni się godzina przed
 * nimi. Na żółto: godzina poza porą, o którą prosili mieszkańcy (tylko ostrzeżenie). Ten sam
 * ksiądz nie może mieć dwóch mieszkań o tej samej godzinie tego samego dnia (zmiana jest cofana).
 * Status "Zaplanowane" można ustawić tylko z datą i godziną.
 * W arkuszu księdza zakładka "Trasa": przy każdym jego dniu pole "Utwórz trasę" tworzy dokument
 * z trasą (jak "Listy wizyt na dzień…"), tylko z jego wizytami, udostępniony do podglądu tylko jemu.
 * Kolejność mieszkań wszędzie (arkusze księży, sortowanie zgłoszeń z menu
 * "Kolęda" -> "Posortuj zgłoszenia"): ulica, nr domu, pora odwiedzin (przed południem, obojętnie,
 * po południu), nr mieszkania.
 */

const MIN_FILL_MS = 3000;   // formularz wysłany szybciej niż 3 s po otwarciu = bot
const MAX_PER_HOUR = 60;    // maks. liczba zgłoszeń na godzinę (łącznie)
const MAX_LOOKUPS_PER_HOUR = 500;   // maks. liczba sprawdzeń terminu na godzinę (łącznie)
const TZ = 'Europe/Warsaw';
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// Zakładka z ustawieniami: w kolumnie A nazwa ustawienia, w kolumnie B wartość.
const SETTINGS = 'Ustawienia';
const SET_ROK = 'Rok';
const SET_TERMIN = 'Zgłoszenia do';
const SET_START = 'Początek trasy';
const SET_FOLDER = 'Folder z listami';
const SET_PFOLDER = 'Folder z arkuszami księży';
const ROK_RE = /^\d{4}([\/-]\d{2}|[\/-]\d{4})?$/;   // 2026/27, 2026/2027, 2027
const PREFIX = 'Zgłoszenia ';                         // zakładka roku: "Zgłoszenia 2026/27"
const DEFAULTS = [
  [SET_ROK, '2026/27', 'Rok wizyty duszpasterskiej, np. 2027/28. Formularz pokazuje go w tytule, a zgłoszenia trafiają do zakładki „Zgłoszenia <rok>” (nowa zakładka powstaje sama).'],
  [SET_TERMIN, new Date(2026, 11, 20, 12), 'Ostatni dzień przyjmowania zgłoszeń (pokazywany w formularzu). Następnego dnia formularz się zamyka. Puste pole = bez terminu.'],
  [SET_START, 'Komandosów 18, 30-334 Kraków', 'Adres, z którego księża wyruszają (zwykle parafia). Od niego liczona jest trasa na listach wizyt. Puste = trasa od pierwszego budynku.'],
  [SET_FOLDER, '', 'Folder na Dysku Google z listami wizyt dla księży (link). Puste = przy pierwszej liście skrypt sam założy folder obok tego arkusza i wpisze tu link. Listy widzą tylko osoby, którym udostępnisz ten folder.'],
  [SET_PFOLDER, '', 'Folder na Dysku z arkuszami księży (link). Puste = skrypt sam go założy w „Moim dysku”. NIE udostępniaj tego folderu: każdy arkusz jest udostępniony tylko swojemu księdzu.']
];

// Ulice parafii (te same co na liście w formularzu). Na ulicach z ODD_ONLY
// do parafii należą tylko numery nieparzyste.
const STREETS = ['Komandosów', 'Ludwinowska', 'Rozdroże', 'Słomiana', 'Swoboda', 'Turecka', 'Zatorska'];
const ODD_ONLY = ['Słomiana'];

const SASIAD = 'Mieszkanie sąsiada';
const TYPY = ['Moje mieszkanie', SASIAD];
const PORY = ['Przed południem (9–14)', 'Po południu (16–21)', 'Obojętnie'];
const STATUSES = ['Nowe', 'Zaplanowane', 'Po wizycie', 'Nie zastano', 'Odwołane'];
// Kilka zgłoszeń tego samego mieszkania: pokazujemy najważniejsze.
const RANK = { zaplanowane: 0, po: 1, brak: 2 };
const PLANNED = 'Zaplanowane';
const ADMIN_COLS = ['Status', 'Data wizyty', 'Godzina wizyty', 'Czas wizyty', 'Ksiądz', 'Uwagi kancelarii'];   // dla kancelarii (na żółto)
// Godziny wizyt do wyboru: 08:00–22:00 co 15 minut (tekst "gg:mm").
const HOURS = (function () {
  const out = [];
  for (let m = 8 * 60; m <= 22 * 60; m += 15) out.push(hhmm_(m));
  return out;
})();
const LAST_MIN = 22 * 60;   // później skrypt nie wylicza godzin
const STEP_MIN = 15;       // domyślny czas wizyty (minuty)
// Czas wizyty do wyboru; pusty = 15 min, przy "Dłuższym spotkaniu" 30 min.
const DURATIONS = ['15 min', '30 min', '45 min', '60 min', '90 min', '120 min'];
// Pora odwiedzin -> godziny, w których mieszkańcy chcą wizyty (poza nimi godzina jest na żółto).
const PORA_HOURS = [[PORY[0], '09:00', '14:00'], [PORY[1], '16:00', '21:00']];
const PM_MIN = minutes_(PORA_HOURS[1][1]);   // wyliczona godzina "po południu" nie wcześniej
const COL_UK = 'Uwagi księdza';   // wpisuje ksiądz w swoim arkuszu
const COL_ID = 'ID';              // ukryta: łączy wiersz z arkuszem księdza
// Lista księży w zakładce "Ustawienia": kolumna E, od 2. wiersza.
const PRIESTS_HEAD = 'Księża';
const PRIESTS_COL = 5;
const PRIESTS_MAX = 50;
// Obok księży: e-mail (konto Google) i link do arkusza księdza (wpisuje skrypt).
const PRIEST_EMAIL_COL = 6, PRIEST_FILE_COL = 7;

// Zakładka "Podział kolędy": stały zestaw budynków parafii i ksiądz wybierany z listy przy każdym.
const PODZIAL = 'Podział kolędy';
const PODZIAL_LOCK = 'Stały zestaw budynków (zmienia go skrypt).';
const REST = ['', 'cała ulica', 'domy', 'pozostałe'];   // = numery tej ulicy, których nie ma w osobnych wierszach
const BUILDINGS = [
  ['Komandosów', '2, 3, 4, 5, 6, 7, 9, 10, 11, 12, 14, 15, 16, 17, 19, 23, 25, 27, pozostałe'],
  ['Ludwinowska', 'cała ulica'],
  ['Rozdroże', '17, 17b, 17c, 21b, 21d, 21e, domy'],
  ['Słomiana', '1, 3, 5, 9, 11, 13, 15, 19, 21, 23, 25, 27, domy'],
  ['Swoboda', 'cała ulica'],
  ['Turecka', 'cała ulica'],
  ['Zatorska', 'cała ulica']
];
// Podział 2026/27 (ogłoszenie parafii), wpisywany przy zakładaniu zakładki. '*' = cała ulica.
const PODZIAL_START = [
  ['ks. Jarosław Nowak', 'Komandosów', '3, 5, 7, 9, 10, 11, 12, 14, 15, 16, 17, 19, 23, 25, 27'],
  ['ks. Jarosław Nowak', 'Ludwinowska', '*'], ['ks. Jarosław Nowak', 'Turecka', '*'],
  ['ks. Jarosław Nowak', 'Zatorska', '*'], ['ks. Jarosław Nowak', 'Swoboda', '*'],
  ['ks. Maciej Medes', 'Słomiana', '*'], ['ks. Maciej Medes', 'Komandosów', '2, 4, 6'],
  ['ks. Maciej Medes', 'Rozdroże', '*']
];
// Kolumny D i E: kiedy ksiądz odwiedza budynek (daty wpisuje kancelaria). Godziny: PORA_HOURS.
const PODZIAL_DATES_COL = 4;
const PODZIAL_DATES = ['Odwiedziny dopołudniowe (9–14)', 'Odwiedziny popołudniowe (16–21)'];
// Daty 2026/27 (ogłoszenie parafii), wpisywane raz, przy dodawaniu tych kolumn.
// "nr: dzień/dzień" = przed południem/po południu, w styczniu 2027; puste = brak odwiedzin o tej porze.
const PODZIAL_DATES_START = {
  'Komandosów': '2: 9/9, 3: 4/4, 4: 9/13, 5: 4/5, 6: 9/14, 7: 4/5, 9: 5/7, 10: 5/7, 11: 8/7, 12: 8/8, 14: 8/8, ' +
    '15: 8/11, 16: 11/12, 17: 11/15, 19: 12/12, 23: 12/15, 25: 12/18, 27: 12/18',
  'Ludwinowska': 'cała ulica: /19',
  'Rozdroże': '17: 16/16, 17b: 16/16, 17c: 16/16, 21b: 16/16, 21d: 16/16, 21e: 16/16, domy: /20',
  'Słomiana': '1: 2/2, 3: 2/2, 5: 2/2, 9: 2/4, 11: 2/4, 13: 4/4, 15: 4/4, 19: 4/5, 21: 4/5, 23: 4/5, 25: 5/7, 27: 5/7',
  'Turecka': 'cała ulica: /19',
  'Zatorska': 'cała ulica: /19'
};
// Ulice, na których popołudniowe odwiedziny zaczynają się później (ogłoszenie: „od 17.00”).
const PM_FROM = { 'Ludwinowska': '17:00' };
const DATES_MAX_AGE = 60;   // dni; starszych dat (poprzednia kolęda) strona nie pokazuje
// Poprzednie nazwy kolumn; setup zamienia je na obecne (dane zostają).
const RENAMED_COLS = { 'Termin wizyty': 'Data wizyty' };

// [parametr z formularza, nagłówek kolumny, maks. długość]
// Adres na początku: po posortowaniu Ulica -> Nr domu -> Nr mieszkania wychodzi trasa.
const FIELDS = [
  ['ulica', 'Ulica', 80],
  ['nr_domu', 'Nr domu', 10],
  ['nr_mieszkania', 'Nr mieszkania', 10],
  ['imie', 'Zgłaszający', 100],
  ['telefon', 'Telefon', 30],
  ['email', 'E-mail', 120],
  ['typ', 'Czyje mieszkanie', 30],
  ['sasiad', 'Sąsiad', 100],
  ['sasiad_tel', 'Telefon sąsiada', 30],
  ['pora', 'Pora odwiedzin', 40],
  ['dluzsze', 'Dłuższe spotkanie', 3],
  ['uwagi', 'Uwagi do parafii', 2000]
];
const REQUIRED = ['ulica', 'nr_domu', 'imie', 'telefon', 'typ', 'pora'];
const HEADERS = ['Data zgłoszenia'].concat(FIELDS.map(f => f[1]), ADMIN_COLS, [COL_UK, COL_ID]);

// ---------- Konfiguracja arkusza (uruchom raz i po każdej aktualizacji kodu) ----------

function setup() {
  const ss = ss_();
  ss.setSpreadsheetTimeZone(TZ);
  setupSettings_(ss);
  setupPodzial_(ss);
  const s = settings_();
  // Zakładka bieżącego roku: nowa albo istniejąca (dopisuje kolumny, odświeża formatowanie).
  if (s.rok) prepare_(yearSheet_(s.rok));
}

// Zakładka "Ustawienia": brakujące ustawienia dopisujemy, istniejących wartości nie ruszamy.
function setupSettings_(ss) {
  let sh = ss.getSheetByName(SETTINGS);
  if (!sh) {
    // Pusty pierwszy arkusz ("Arkusz1") dostaje naszą nazwę, zamiast tworzyć drugi.
    const first = ss.getSheets()[0];
    if (first.getLastRow() === 0) { sh = first; sh.setName(SETTINGS); }
    else sh = ss.insertSheet(SETTINGS);
  }
  if (sh.getLastRow() === 0) sh.getRange(1, 1, 1, 3).setValues([['Ustawienie', 'Wartość', 'Opis']]);
  const keys = sh.getRange(1, 1, sh.getLastRow(), 1).getValues().map(r => String(r[0]).trim());
  // Ostatni wiersz z ustawieniem w kolumnie A (lista księży w kolumnie E może być dłuższa).
  let lastA = keys.length;
  while (lastA > 0 && !keys[lastA - 1]) lastA--;
  DEFAULTS.forEach(function (d) {
    let row = keys.indexOf(d[0]) + 1;
    if (!row) {
      row = ++lastA;
      keys[row - 1] = d[0];
      // Rok jako tekst: inaczej Arkusze mogłyby zamienić np. "2027/01" na datę.
      if (d[0] === SET_ROK) sh.getRange(row, 2).setNumberFormat('@');
      sh.getRange(row, 1, 1, 3).setValues([d]);
    }
    if (d[0] === SET_ROK) sh.getRange(row, 2).setNumberFormat('@');
    if (d[0] === SET_TERMIN) {
      // Data z kalendarzykiem (dwuklik na komórce).
      sh.getRange(row, 2).setNumberFormat('dd.mm.yyyy')
        .setDataValidation(SpreadsheetApp.newDataValidation().requireDate().setAllowInvalid(false).build());
    }
  });
  sh.getRange(1, 1, 1, 3).setFontWeight('bold').setBackground('#e8eaed');
  sh.getRange(2, 2, DEFAULTS.length, 1).setBackground('#fff2cc').setFontWeight('bold');
  sh.setColumnWidth(1, 160); sh.setColumnWidth(2, 130); sh.setColumnWidth(3, 560);
  sh.getRange(1, 3, DEFAULTS.length + 1, 1).setWrap(true);

  // Lista księży (kolumna E): z niej wybiera się kapłana w kolumnie "Ksiądz".
  const head = sh.getRange(1, PRIESTS_COL);
  if (String(head.getValues()[0][0]).trim() === '') head.setValue(PRIESTS_HEAD);
  head.setFontWeight('bold').setBackground('#e8eaed')
    .setNote('Wpisz kapłanów jeden pod drugim, np. „ks. Jan Kowalski”. Pojawią się na liście w kolumnie „Ksiądz” w zakładce zgłoszeń, w „' + PODZIAL + '” i na stronie w „Sprawdź termin”.');
  sh.getRange(2, PRIESTS_COL, PRIESTS_MAX, 1).setBackground('#fff2cc').setNumberFormat('@');
  sh.setColumnWidth(PRIESTS_COL - 1, 30); sh.setColumnWidth(PRIESTS_COL, 220);
  // Dawna kolumna "Ulice" (G) z linkiem obok (H): ulice są teraz w zakładce "Podział kolędy".
  if (String(sh.getRange(1, 7).getValue()).trim() === 'Ulice') sh.getRange(1, 7, PRIESTS_MAX + 1, 2).clear().clearNote();
  // Obok każdego księdza: konto Google i link do jego arkusza (menu "Kolęda" -> "Arkusze księży").
  [[PRIEST_EMAIL_COL, 'E-mail (konto Google)', 220, 'Konto Google księdza (np. Gmail). Tylko z nim zostanie udostępniony jego arkusz.'],
    [PRIEST_FILE_COL, 'Arkusz księdza', 260, 'Link wpisuje skrypt (menu „Kolęda” → „Arkusze księży: utwórz / odśwież”).']
  ].forEach(function (c) {
    const h = sh.getRange(1, c[0]);
    if (String(h.getValues()[0][0]).trim() === '') h.setValue(c[1]);
    h.setFontWeight('bold').setBackground('#e8eaed').setNote(c[3]);
    sh.setColumnWidth(c[0], c[2]);
  });
  sh.getRange(2, PRIEST_EMAIL_COL, PRIESTS_MAX, 1).setBackground('#fff2cc').setNumberFormat('@');
  sh.setFrozenRows(1);
}

// Zakładka "Podział kolędy": budynki ze stałego zestawu (brakujące dopisuje na końcu), obok ksiądz
// z listy. Przy zakładaniu wpisuje podział 2026/27; potem wybory kancelarii zostają.
function setupPodzial_(ss) {
  const set = ss.getSheetByName(SETTINGS);
  let sh = ss.getSheetByName(PODZIAL);
  const fresh = !sh;
  if (!sh) sh = ss.insertSheet(PODZIAL, set ? set.getIndex() : ss.getSheets().length);
  if (sh.getLastRow() === 0) sh.getRange(1, 1, 1, 3).setValues([['Ulica', 'Nr domu', 'Ksiądz']]);
  const have = Object.create(null);
  if (sh.getLastRow() > 1) {
    sh.getRange(2, 1, sh.getLastRow() - 1, 2).getDisplayValues().forEach(r => { have[r[0].trim() + '|' + nr_(r[1])] = true; });
  }
  const seed = fresh && set ? seedPodzial_(set) : Object.create(null);
  const add = [];
  BUILDINGS.forEach(function (b) {
    b[1].split(',').map(x => x.trim()).forEach(function (nr) {
      if (have[b[0] + '|' + nr_(nr)]) return;
      add.push([b[0], nr, seed[b[0] + '|' + nr_(nr)] || seed[b[0] + '|*'] || '']);
    });
  });
  if (add.length) sh.getRange(sh.getLastRow() + 1, 1, add.length, 3).setNumberFormat('@').setValues(add);

  const rows = Math.max(sh.getMaxRows() - 1, 1);
  // Daty odwiedzin: nagłówki i daty z ogłoszenia tylko za pierwszym razem, potem zostają wpisy kancelarii.
  const dHead = sh.getRange(1, PODZIAL_DATES_COL, 1, 2);
  if (dHead.getDisplayValues()[0].every(x => !x.trim())) {
    dHead.setValues([PODZIAL_DATES]);
    seedDates_(sh);
  }
  dHead.setFontWeight('bold').setBackground('#fff2cc').setWrap(true)
    .setNote('Dzień odwiedzin w tym budynku. Dwuklik na komórce otwiera kalendarz. Puste = brak odwiedzin o tej porze. ' +
      'Te daty widać na stronie w „Sprawdź termin”, dopóki mieszkanie nie ma własnego terminu.');
  sh.setColumnWidth(PODZIAL_DATES_COL, 170); sh.setColumnWidth(PODZIAL_DATES_COL + 1, 170);
  sh.getRange(2, PODZIAL_DATES_COL, rows, 2).setBackground('#fffbea').setHorizontalAlignment('left')
    .setNumberFormat('dd.mm.yyyy" "ddd')
    .setDataValidation(SpreadsheetApp.newDataValidation().requireDate().setAllowInvalid(false).build());
  sh.getRange(1, 1, 1, 3).setFontWeight('bold').setBackground('#e8eaed');
  sh.getRange(1, 3).setBackground('#fff2cc');
  sh.setFrozenRows(1);
  sh.setColumnWidth(1, 150); sh.setColumnWidth(2, 110); sh.setColumnWidth(3, 240);
  sh.getRange(2, 1, rows, 3).setNumberFormat('@');
  sh.getRange(2, 1, rows, 1).setDataValidation(
    SpreadsheetApp.newDataValidation().requireValueInList(STREETS, true).setAllowInvalid(false).build());
  if (set) sh.getRange(2, 3, rows, 1).setBackground('#fffbea').setDataValidation(SpreadsheetApp.newDataValidation()
    .requireValueInRange(set.getRange(2, PRIESTS_COL, PRIESTS_MAX, 1), true).setAllowInvalid(false).build());
  sh.getRange(1, 2).setNote('„cała ulica”, „domy”, „pozostałe” = wszystkie numery tej ulicy, których nie ma w osobnych wierszach.');
  sh.getRange(1, 3).setNote('Wybierz księdza z listy (lista: „Ustawienia”, kolumna „Księża”). Puste = adres bez księdza. ' +
    'Zgłoszenia z tego budynku dostaną tego księdza w kolumnie „Ksiądz” (chyba że kancelaria wybrała tam innego ręcznie). ' +
    'Zmiany przechodzą przy synchronizacji: co ' + SYNC_MINUTES + ' minut albo przyciskiem „Arkusze księży”.');
  // Ulice i numery są stałe: przy próbie zmiany Arkusze ostrzegają.
  sh.getProtections(SpreadsheetApp.ProtectionType.RANGE).forEach(p => { if (p.getDescription() === PODZIAL_LOCK) p.remove(); });
  sh.getRange(2, 1, rows, 2).protect().setDescription(PODZIAL_LOCK).setWarningOnly(true);
}

// Wpisuje daty odwiedzin 2026/27 w puste komórki przy budynkach z ogłoszenia.
function seedDates_(sh) {
  const n = sh.getLastRow() - 1;
  if (n < 1) return;
  const day = Object.create(null);   // "ulica|nr" -> [data przed południem, data po południu]
  Object.keys(PODZIAL_DATES_START).forEach(function (ulica) {
    PODZIAL_DATES_START[ulica].split(',').forEach(function (x) {
      const p = x.split(':');
      day[ulica + '|' + nr_(p[0])] = p[1].trim().split('/').map(d => d ? new Date(2027, 0, +d, 12) : '');
    });
  });
  const adr = sh.getRange(2, 1, n, 2).getDisplayValues();
  const cells = sh.getRange(2, PODZIAL_DATES_COL, n, 2);
  cells.setValues(cells.getValues().map(function (r, i) {
    const d = day[adr[i][0].trim() + '|' + nr_(adr[i][1])] || ['', ''];
    return r.map((v, k) => v === '' ? d[k] : v);
  }));
}

// Podział 2026/27: "ulica|nr" (albo "ulica|*") -> ksiądz z listy w "Ustawieniach". Księdza szukamy
// na liście po nazwisku; gdy go nie ma, dopisujemy.
function seedPodzial_(set) {
  const list = set.getRange(2, PRIESTS_COL, PRIESTS_MAX, 1).getDisplayValues().map(r => r[0].trim());
  const who = Object.create(null);
  const out = Object.create(null);
  PODZIAL_START.forEach(function (p) {
    if (!(p[0] in who)) {
      const last = p[0].split(' ').pop().toLowerCase();
      let name = list.find(x => x && x.toLowerCase().split(/\s+/).indexOf(last) !== -1);
      if (!name) {
        const free = list.indexOf('');
        name = p[0];
        if (free !== -1) { list[free] = name; set.getRange(free + 2, PRIESTS_COL).setValue(name); }
      }
      who[p[0]] = name;
    }
    p[2].split(',').forEach(nr => { out[p[1] + '|' + (nr.trim() === '*' ? '*' : nr_(nr.trim()))] = who[p[0]]; });
  });
  return out;
}

// Podział z zakładki: ulica -> { nr -> ksiądz, '*' -> ksiądz dla pozostałych numerów }.
// Wiersze bez księdza albo z księdzem spoza listy w "Ustawieniach" nie liczą się.
function podzial_(priests, warnings) {
  const out = Object.create(null);
  const sh = ss_().getSheetByName(PODZIAL);
  if (!sh || sh.getLastRow() < 2) {
    warnings.push('Brak zakładki „' + PODZIAL + '” (uruchom setup): księża nie są przydzielani według adresów.');
    return out;
  }
  const names = priests.map(p => p.name);
  const bad = Object.create(null), dup = [];
  sh.getRange(2, 1, sh.getLastRow() - 1, 3).getDisplayValues().forEach(function (r) {
    const ulica = r[0].trim(), nr = r[1].trim(), who = r[2].trim();
    if (!ulica || !who) return;
    if (names.indexOf(who) === -1) { bad[who] = true; return; }
    const key = REST.indexOf(nr.toLowerCase()) !== -1 ? '*' : nr_(nr);
    const u = out[ulica] = out[ulica] || Object.create(null);
    if (u[key] && u[key] !== who) dup.push(ulica + ' ' + (nr || 'cała ulica'));
    else u[key] = who;
  });
  if (Object.keys(bad).length) {
    warnings.push('„' + PODZIAL + '”: ksiądz spoza listy w „Ustawieniach”: ' + Object.keys(bad).join(', ') + ' (te wiersze się nie liczą).');
  }
  if (dup.length) warnings.push('„' + PODZIAL + '”: budynek z dwoma różnymi księżmi (liczy się pierwszy): ' + dup.join(', ') + '.');
  return out;
}

function ownerOf_(pod, ulica, dom) {
  const u = pod[ulica];
  return u ? u[nr_(dom)] || u['*'] || '' : '';
}

// Ogólne dni odwiedzin budynku z "Podziału kolędy" (dla strony): osobny wiersz budynku,
// a gdy go nie ma, wiersz "cała ulica" / "domy" / "pozostałe". Bez dat: null.
function buildingDates_(ulica, dom) {
  if (ODD_ONLY.indexOf(ulica) !== -1 && parseInt(dom, 10) % 2 !== 1) return null;
  const sh = ss_().getSheetByName(PODZIAL);
  if (!sh || sh.getLastRow() < 2) return null;
  const rows = sh.getDataRange().getValues().slice(1).filter(r => String(r[0]).trim() === ulica);
  const row = rows.find(r => nr_(r[1]) === nr_(dom)) ||
    rows.find(r => REST.indexOf(String(r[1]).trim().toLowerCase()) !== -1);
  if (!row) return null;
  const terminy = [];
  PORA_HOURS.forEach(function (p, i) {
    const d = date_(row[PODZIAL_DATES_COL - 1 + i]);
    if (!d || Date.now() - d.getTime() > DATES_MAX_AGE * 86400000) return;
    terminy.push({ data: day_(d), od: (i === 1 && PM_FROM[ulica]) || p[1], do: p[2] });
  });
  return terminy.length ? { wynik: 'ogolny', terminy: terminy, ksiadz: String(row[2]).trim().slice(0, 80) } : null;
}

// Zakładka danego roku; gdy jej nie ma, powstaje (na początku, jako pierwsza).
function yearSheet_(rok) {
  const ss = ss_();
  const name = PREFIX + rok;
  let sh = ss.getSheetByName(name);
  if (!sh) {
    sh = ss.insertSheet(name, 0);
    prepare_(sh);
  }
  return sh;
}

// Nagłówki i formatowanie zakładki ze zgłoszeniami.
function prepare_(sh) {
  if (sh.getLastRow() === 0) {
    sh.getRange(1, 1, 1, HEADERS.length).setValues([HEADERS]);
  } else {
    let have = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0];
    // Kolumna z wersji z wyliczanymi godzinami: już niepotrzebna.
    const old = have.indexOf('Dalej od tej godziny');
    if (old !== -1) { sh.deleteColumn(old + 1); have = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0]; }
    // Kolumny o dawnych nazwach dostają obecne.
    have.forEach(function (h, idx) {
      const to = RENAMED_COLS[h];
      if (to && have.indexOf(to) === -1) { sh.getRange(1, idx + 1).setValue(to); have[idx] = to; }
    });
    // Brakujące kolumny kancelarii wstawiamy zaraz za poprzednią
    // (np. "Godzina wizyty" za "Data wizyty", "Ksiądz" za "Godzina wizyty").
    for (let i = 1; i < ADMIN_COLS.length; i++) {
      const prev = have.indexOf(ADMIN_COLS[i - 1]) + 1;
      if (prev && have.indexOf(ADMIN_COLS[i]) === -1) {
        sh.insertColumnAfter(prev);
        sh.getRange(1, prev + 1).setValue(ADMIN_COLS[i]);
        have = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0];
      }
    }
    // Pozostałe brakujące kolumny dopisujemy na końcu.
    const add = HEADERS.filter(h => have.indexOf(h) === -1);
    if (add.length) sh.getRange(1, have.length + 1, 1, add.length).setValues([add]);
  }

  // Dalej pracujemy na faktycznym układzie kolumn (kancelaria mogła je przestawić).
  const actual = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0];
  const n = actual.length;
  const rows = sh.getMaxRows() - 1;
  sh.getRange(1, 1, 1, n).setFontWeight('bold').setBackground('#e8eaed').setWrap(true).setVerticalAlignment('middle');
  sh.setFrozenRows(1);
  actual.forEach(function (h, idx) {
    const col = idx + 1;
    if (ADMIN_COLS.indexOf(h) !== -1) sh.getRange(1, col).setBackground('#fff2cc');
    if (h === COL_UK) sh.getRange(1, col).setBackground('#dbe8f7').setNote('Wpisuje ksiądz w swoim arkuszu (synchronizacja co 10 minut).');
    let w = 130;
    if (/^Uwagi/.test(h)) w = 320;
    if (h === 'Ulica' || h === 'Zgłaszający' || h === 'Sąsiad' || h === 'E-mail') w = 170;
    if (/^Nr /.test(h) || h === 'Dłuższe spotkanie') w = 90;
    if (h === 'Data wizyty' || h === 'Godzina wizyty') w = 115;
    if (h === 'Czas wizyty') w = 90;
    if (h === 'Ksiądz') w = 190;
    if (h === 'Pora odwiedzin' || h === 'Czyje mieszkanie') w = 150;
    sh.setColumnWidth(col, w);
    if (/^Uwagi/.test(h)) sh.getRange(2, col, rows, 1).setWrap(true);
    if (h === 'Data wizyty') {
      // Data z kalendarzykiem (dwuklik na komórce).
      sh.getRange(2, col, rows, 1).setNumberFormat('dd.mm.yyyy')
        .setDataValidation(SpreadsheetApp.newDataValidation().requireDate().setAllowInvalid(false).build());
      sh.getRange(1, col).setNote('Dwuklik na komórce otwiera kalendarz. Termin widać na stronie w zakładce „Sprawdź termin”, gdy Status = Zaplanowane.');
    }
    if (h === 'Godzina wizyty') {
      // Godzina z listy, zapisana tekstem "gg:mm" (dotychczasowe wpisy zamieniamy na ten zapis).
      // Na stronę idzie godzina dokładnie tak, jak widać w komórce.
      const g = sh.getRange(2, col, rows, 1);
      const now = g.getDisplayValues().map(r => [hourText_(r[0])]);
      g.clearDataValidations().setNumberFormat('@').setValues(now)
        .setDataValidation(SpreadsheetApp.newDataValidation().requireValueInList(HOURS, true).setAllowInvalid(true).build());
      sh.getRange(1, col).setNote(MAIN_HOUR_NOTE);
    }
    if (h === 'Czas wizyty') {
      // Ustawia ksiądz w swoim arkuszu; tu tylko przechowujemy (ukryta).
      sh.getRange(2, col, rows, 1).setNumberFormat('@')
        .setDataValidation(SpreadsheetApp.newDataValidation().requireValueInList(DURATIONS, true).setAllowInvalid(false).build());
      sh.getRange(1, col).setNote('Czas wizyty ustawia ksiądz w swoim arkuszu. Kolumna potrzebna do synchronizacji – nie usuwaj.');
      sh.hideColumns(col);
    }
    if (h === 'Ksiądz') {
      // Lista rozwijana z kolumny "Księża" w "Ustawieniach" (nowe nazwiska pojawiają się same).
      const set = ss_().getSheetByName(SETTINGS);
      const r = sh.getRange(2, col, rows, 1).setNumberFormat('@');
      if (set) r.setDataValidation(SpreadsheetApp.newDataValidation()
        .requireValueInRange(set.getRange(2, PRIESTS_COL, PRIESTS_MAX, 1), true).setAllowInvalid(false).build());
      sh.getRange(1, col).setNote('Wybierz z listy. Listę księży zmienia się w zakładce „Ustawienia”, kolumna „Księża”.');
    }
  });
  const dataCol = actual.indexOf('Data zgłoszenia') + 1;
  if (dataCol) sh.getRange(2, dataCol, rows, 1).setNumberFormat('dd.mm.yyyy hh:mm');
  sh.getRange(2, 1, rows, n).setVerticalAlignment('top');
  const statusCol = actual.indexOf('Status') + 1;
  if (statusCol) sh.getRange(1, statusCol).setNote('„Zaplanowane” można wybrać tylko, gdy wpisana jest data i godzina wizyty.');
  if (statusCol) sh.getRange(2, statusCol, rows, 1).setDataValidation(
    SpreadsheetApp.newDataValidation().requireValueInList(STATUSES, true).setAllowInvalid(false).build());
  hourRules_(sh, actual);
  // ID łączy wiersz z arkuszem księdza: ukryte, nie zmieniać.
  const idCol = actual.indexOf(COL_ID) + 1;
  if (idCol) {
    sh.getRange(2, idCol, rows, 1).setNumberFormat('@');
    sh.getRange(1, idCol).setNote('Numer zgłoszenia nadawany przez skrypt. Nie zmieniaj i nie kopiuj.');
    sh.hideColumns(idCol);
  }
}

// Prosty wyzwalacz (działa sam): po zmianie roku w "Ustawieniach"
// od razu powstaje zakładka nowego roku.
// W zakładce zgłoszeń pilnuje, żeby "Zaplanowane" było tylko z datą i godziną.
function onEdit(e) {
  const sh = e && e.range ? e.range.getSheet() : null;
  if (!sh) return;
  if (sh.getName().indexOf(PREFIX) === 0) { guardHour_(e, sh); guardPlanned_(e, sh); return; }
  if (sh.getName() !== SETTINGS) return;
  const s = settings_();
  if (s.rok) yearSheet_(s.rok);
}

// ---------- Ustawienia ----------

function settings_() {
  const out = { rok: '', termin: null, start: '', folder: '', pfolder: '' };
  const sh = ss_().getSheetByName(SETTINGS);
  if (!sh || sh.getLastRow() < 2) return out;
  sh.getRange(2, 1, sh.getLastRow() - 1, 2).getValues().forEach(function (r) {
    const k = String(r[0]).trim();
    if (k === SET_ROK) out.rok = String(r[1]).trim();
    if (k === SET_TERMIN) out.termin = date_(r[1]);
    if (k === SET_START) out.start = String(r[1]).trim().slice(0, 200);
    if (k === SET_FOLDER) out.folder = String(r[1]).trim();
    if (k === SET_PFOLDER) out.pfolder = String(r[1]).trim();
  });
  if (!ROK_RE.test(out.rok)) out.rok = '';
  return out;
}

// Zgłoszenia przyjmujemy, gdy rok jest wpisany, a termin nie minął (dzień terminu jeszcze tak).
function isOpen_(s) {
  if (!s.rok) return false;
  if (!s.termin) return true;
  return day_(new Date()) <= day_(s.termin);
}

function day_(d) { return Utilities.formatDate(d, TZ, 'yyyy-MM-dd'); }

// Data z komórki: obiekt Date albo tekst "20.12.2026".
function date_(v) {
  if (Object.prototype.toString.call(v) === '[object Date]') return isNaN(v.getTime()) ? null : v;
  const m = /^(\d{1,2})[.\-\/](\d{1,2})[.\-\/](\d{4})$/.exec(String(v || '').trim());
  return m ? new Date(+m[3], +m[2] - 1, +m[1], 12) : null;
}

// ---------- Strona formularza pyta o rok i termin ----------

function doGet(e) {
  try {
    const action = e && e.parameter && e.parameter.action;
    if (action !== 'ustawienia') return json_({ ok: false, error: 'invalid' });
    const s = settings_();
    return json_({ ok: true, rok: s.rok, termin: s.termin ? day_(s.termin) : '', otwarte: isOpen_(s) });
  } catch (err) {
    console.error(err);
    return json_({ ok: false, error: 'server' });
  }
}

// ---------- Przyjmowanie zgłoszeń ----------

function doPost(e) {
  try {
    return handlePost_((e && e.parameter) || {});
  } catch (err) {
    // Szczegóły błędu tylko w dzienniku skryptu, nie w odpowiedzi.
    console.error(err);
    return json_({ ok: false, error: 'server' });
  }
}

function handlePost_(p) {
  // Pułapka na boty: pole niewidoczne dla ludzi musi być puste.
  // Botowi odpowiadamy "ok", żeby nie próbował dalej.
  if (p.website) return json_({ ok: true });
  if (p.form === 'sprawdz') return lookup_(p);
  if (p.form !== 'koleda') return json_({ ok: false, error: 'invalid' });

  // Formularz wysłany zbyt szybko po otwarciu strony.
  const elapsed = Number(p.elapsed);
  if (!(elapsed >= MIN_FILL_MS)) return json_({ ok: false, error: 'too_fast' });

  const s = settings_();
  if (!isOpen_(s)) return json_({ ok: false, error: 'closed' });

  if (p.zgoda_rodo !== 'Tak') return json_({ ok: false, error: 'invalid' });

  const v = Object.create(null);
  FIELDS.forEach(function (f) { v[f[0]] = clean_(p[f[0]], f[2]); });

  // Te same reguły co w formularzu, sprawdzone ponownie po stronie serwera.
  if (REQUIRED.some(k => !v[k])) return json_({ ok: false, error: 'invalid' });
  if (!phoneOk_(v.telefon)) return json_({ ok: false, error: 'invalid' });
  if (v.email && !EMAIL_RE.test(v.email)) return json_({ ok: false, error: 'invalid' });
  if (TYPY.indexOf(v.typ) === -1 || PORY.indexOf(v.pora) === -1) return json_({ ok: false, error: 'invalid' });
  if (STREETS.indexOf(v.ulica) === -1) return json_({ ok: false, error: 'invalid' });
  if (ODD_ONLY.indexOf(v.ulica) !== -1 && parseInt(v.nr_domu, 10) % 2 !== 1) return json_({ ok: false, error: 'invalid' });
  if (['', 'Tak', 'Nie'].indexOf(v.dluzsze) === -1) return json_({ ok: false, error: 'invalid' });
  if (v.typ !== SASIAD) { v.sasiad = ''; v.sasiad_tel = ''; }
  if (v.sasiad_tel && !phoneOk_(v.sasiad_tel)) return json_({ ok: false, error: 'invalid' });

  const values = Object.create(null);
  FIELDS.forEach(function (f) {
    const k = f[0], x = v[k];
    if (k === 'telefon' || k === 'sasiad_tel') values[f[1]] = x ? "'" + x : '';   // telefon jako tekst
    else if (k === 'nr_domu' || k === 'nr_mieszkania') values[f[1]] = number_(x);
    else values[f[1]] = safeText_(x);
  });
  values['Data zgłoszenia'] = new Date();
  values['Status'] = 'Nowe';
  values[COL_ID] = newId_();

  const lock = LockService.getScriptLock();
  if (!lock.tryLock(10000)) return json_({ ok: false, error: 'busy' });
  try {
    // Limit zgłoszeń na godzinę.
    const cache = CacheService.getScriptCache();
    const key = 'n' + Math.floor(Date.now() / 3600000);
    const count = Number(cache.get(key) || 0);
    if (count >= MAX_PER_HOUR) return json_({ ok: false, error: 'rate_limited' });
    cache.put(key, String(count + 1), 3600);

    const sh = yearSheet_(s.rok);
    const headers = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0];
    sh.appendRow(headers.map(h => (h in values ? values[h] : '')));
  } finally {
    lock.releaseLock();
  }
  return json_({ ok: true });
}

// ---------- "Sprawdź termin" ----------

// Najpierw szuka zgłoszenia w zakładce bieżącego roku po adresie (ulica, nr domu, nr mieszkania):
// zaplanowane (data, godzina) albo po wizycie. Gdy terminu nie ma, ogólne dni odwiedzin budynku
// z "Podziału kolędy", a bez nich "brak"; w obu wypadkach "zgloszenie" = czy adres jest zgłoszony.
function lookup_(p) {
  const ulica = clean_(p.ulica, 80);
  const dom = nr_(clean_(p.nr_domu, 10));
  const lokal = nr_(clean_(p.nr_mieszkania, 10));
  if (STREETS.indexOf(ulica) === -1 || !dom) return json_({ ok: false, error: 'invalid' });

  // Limit sprawdzeń na godzinę (przybliżony, bez blokady).
  const cache = CacheService.getScriptCache();
  const key = 'q' + Math.floor(Date.now() / 3600000);
  const count = Number(cache.get(key) || 0);
  if (count >= MAX_LOOKUPS_PER_HOUR) return json_({ ok: false, error: 'rate_limited' });
  cache.put(key, String(count + 1), 3600);

  const v = findVisit_(ulica, dom, lokal);
  if (v && v.wynik !== 'brak') return json_(Object.assign({ ok: true }, v));
  return json_(Object.assign({ ok: true, zgloszenie: !!v }, buildingDates_(ulica, dom) || { wynik: 'brak' }));
}

// Najważniejsze zgłoszenie pod tym adresem ("brak" = bez ustalonego terminu); bez zgłoszenia null.
function findVisit_(ulica, dom, lokal) {
  const s = settings_();
  const sh = s.rok ? ss_().getSheetByName(PREFIX + s.rok) : null;
  if (!sh || sh.getLastRow() < 2) return null;
  const rng = sh.getRange(1, 1, sh.getLastRow(), sh.getLastColumn());
  const vals = rng.getValues();
  const disp = rng.getDisplayValues();   // godzina dokładnie tak, jak widać w arkuszu
  const col = Object.create(null);
  vals[0].forEach(function (h, i) { if (h !== '' && !(h in col)) col[h] = i; });
  if (col['Ulica'] === undefined || col['Nr domu'] === undefined) return null;
  const cell = (r, h) => (col[h] === undefined ? '' : r[col[h]]);

  let best = null;
  for (let i = 1; i < vals.length; i++) {
    const r = vals[i];
    if (String(cell(r, 'Ulica')).trim() !== ulica) continue;
    if (nr_(cell(r, 'Nr domu')) !== dom || nr_(cell(r, 'Nr mieszkania')) !== lokal) continue;
    if (String(cell(r, 'Status')).trim() === 'Odwołane') continue;
    const res = visit_(r, disp[i], cell);
    if (!best || RANK[res.wynik] < RANK[best.wynik]) best = res;
  }
  return best;
}

function visit_(r, d, cell) {
  const status = String(cell(r, 'Status')).trim();
  if (status === PLANNED) {
    const data = date_(cell(r, 'Data wizyty'));
    // "Zaplanowane" bez daty: dla mieszkańca to wciąż "termin nieustalony".
    if (!data) return { wynik: 'brak' };
    return {
      wynik: 'zaplanowane',
      data: day_(data),
      godzina: String(cell(d, 'Godzina wizyty')).trim().slice(0, 40),
      ksiadz: String(cell(d, 'Ksiądz')).trim().slice(0, 80)
    };
  }
  if (status === 'Po wizycie') return { wynik: 'po' };
  return { wynik: 'brak' };
}

// Numer domu / mieszkania do porównania: "15 A" = "15a", 18 (liczba) = "18".
function nr_(v) {
  return String(v == null ? '' : v).toLowerCase().replace(/\s+/g, '');
}

// ---------- Listy wizyt dla księży (menu "Kolęda" w arkuszu) ----------

const CITY = 'Kraków';
const WEEKDAYS = ['niedziela', 'poniedziałek', 'wtorek', 'środa', 'czwartek', 'piątek', 'sobota'];
const MONTHS = ['stycznia', 'lutego', 'marca', 'kwietnia', 'maja', 'czerwca', 'lipca', 'sierpnia',
  'września', 'października', 'listopada', 'grudnia'];
const LABELS = '123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ';   // oznaczenia budynków na mapie
const MAX_WAYPOINTS = 23;   // tyle punktów pośrednich przyjmuje wyznaczanie trasy
const LINK_WAYPOINTS = 9;   // tyle punktów pośrednich przyjmuje link do Google Maps
const FOLDER_NAME = 'Kolęda – listy wizyt dla księży';
const PAGE_W = 523;         // szerokość tekstu na A4 przy marginesach 36 pt
const MAP_W = 640, MAP_H = 400;
const C_GOLD = '#79621c', C_GREY = '#6b6b6b', C_RED = '#b3261e', C_HEAD = '#efe9d8', C_ZEBRA = '#f8f6f0';

// Prosty wyzwalacz (działa sam): menu "Kolęda" po otwarciu arkusza.
function onOpen() {
  SpreadsheetApp.getUi().createMenu('Kolęda')
    .addItem('Listy wizyt na dzień…', 'showLists')
    .addItem('Arkusze księży: utwórz / odśwież', 'makePriestSheets')
    .addItem('Posortuj zgłoszenia (ulica, dom, pora, mieszkanie)', 'sortMain')
    .addToUi();
}

// Okienko z wyborem dnia.
function showLists() {
  const days = visitDays_();
  const today = day_(new Date());
  let pick = days.findIndex(d => d.day >= today);
  if (pick === -1) pick = days.length - 1;
  const opts = days.map(function (d, i) {
    const n = d.n + ' ' + plural_(d.n, 'mieszkanie', 'mieszkania', 'mieszkań');
    return '<option value="' + d.day + '"' + (i === pick ? ' selected' : '') + '>' +
      esc_(cap_(WEEKDAYS[dayDate_(d.day).getDay()]) + ', ' + dotted_(d.day) + ' — ' + n) + '</option>';
  }).join('');
  const html = [
    '<style>',
    'body{font:14px/1.45 Arial,sans-serif;color:#212529;margin:0;padding:2px 4px}',
    'label{display:block;font-weight:bold;margin-bottom:6px}',
    'select{width:100%;font:inherit;padding:7px;margin-bottom:12px}',
    'button{font:inherit;font-weight:bold;padding:8px 18px;background:#79621c;color:#fff;border:0;cursor:pointer}',
    'button:disabled{opacity:.6;cursor:default}',
    '.note{color:#6b6b6b;font-size:12.5px;margin:14px 0 0}',
    '#msg{margin-top:14px}#msg a{font-weight:bold;color:#79621c}',
    '.warn{margin:8px 0 0;padding:6px 8px;background:#fff6d1;font-size:13px}.err{color:#b3261e}',
    '</style>',
    days.length
      ? '<label for="d">Dzień wizyt</label><select id="d">' + opts + '</select>' +
        '<button id="go">Utwórz listy</button><div id="msg" aria-live="polite"></div>' +
        '<p class="note">Każdy ksiądz dostaje osobną stronę. Ten sam dzień można utworzyć ponownie ' +
        '(np. po wpisaniu godzin) — dokument zostanie zaktualizowany.</p>'
      : '<p>Żadne zgłoszenie nie ma jeszcze wpisanej „Daty wizyty”.</p>',
    '<script>',
    'var go=document.getElementById("go"),msg=document.getElementById("msg");',
    'if(go)go.onclick=function(){',
    ' go.disabled=true;msg.className="";msg.textContent="Tworzę listy… To może potrwać do pół minuty.";',
    ' google.script.run.withSuccessHandler(function(r){',
    '  go.disabled=false;msg.textContent="";',
    '  var a=document.createElement("a");a.href=r.url;a.target="_blank";a.textContent="Otwórz: "+r.name;msg.appendChild(a);',
    '  r.warnings.forEach(function(w){var p=document.createElement("p");p.className="warn";p.textContent=w;msg.appendChild(p);});',
    ' }).withFailureHandler(function(e){',
    '  go.disabled=false;msg.className="err";msg.textContent=(e&&e.message)||String(e);',
    ' }).makeLists(document.getElementById("d").value);',
    '};',
    '</script>'
  ].join('\n');
  SpreadsheetApp.getUi().showModalDialog(
    HtmlService.createHtmlOutput(html).setWidth(470).setHeight(320), 'Listy wizyt dla księży');
}

// Dni, na które są wpisane wizyty (bez odwołanych), z liczbą mieszkań.
function visitDays_() {
  const count = Object.create(null);
  visits_().forEach(v => { count[v.day] = (count[v.day] || 0) + 1; });
  return Object.keys(count).sort().map(d => ({ day: d, n: count[d] }));
}

// Zgłoszenia z wpisaną "Datą wizyty" z zakładki bieżącego roku (wartości tak, jak widać w arkuszu).
function visits_() {
  const d = yearData_(settings_().rok);
  if (!d) return [];
  const vals = d.vals, disp = d.disp, col = d.col;
  if (col['Data wizyty'] === undefined || col['Ulica'] === undefined) return [];
  const out = [];
  for (let i = 1; i < vals.length; i++) {
    const get = h => (col[h] === undefined ? '' : String(disp[i][col[h]]).trim());
    const data = date_(vals[i][col['Data wizyty']]);
    const status = get('Status');
    if (!data || status === 'Odwołane' || !get('Ulica')) continue;
    const sasiad = get('Czyje mieszkanie') === SASIAD;
    out.push({
      day: day_(data), status: status,
      ulica: get('Ulica'), dom: get('Nr domu'), lokal: get('Nr mieszkania'),
      imie: get('Zgłaszający'), tel: get('Telefon'),
      sasiad: sasiad, sasiadImie: sasiad ? get('Sąsiad') : '', sasiadTel: sasiad ? get('Telefon sąsiada') : '',
      pora: get('Pora odwiedzin'), dluzsze: get('Dłuższe spotkanie') === 'Tak',
      uwagi: get('Uwagi do parafii'), uwagiK: get('Uwagi kancelarii'),
      godzina: get('Godzina wizyty'), ksiadz: get('Ksiądz')
    });
  }
  return out;
}

// Zakładka zgłoszeń danego roku: wartości, to co widać w komórkach, i numery kolumn po nagłówkach.
function yearData_(rok) {
  const sh = rok ? ss_().getSheetByName(PREFIX + rok) : null;
  if (!sh || sh.getLastRow() < 2) return null;
  const rng = sh.getRange(1, 1, sh.getLastRow(), sh.getLastColumn());
  const vals = rng.getValues();
  const col = Object.create(null);
  vals[0].forEach(function (h, i) { if (h !== '' && !(h in col)) col[h] = i; });
  return { sh: sh, vals: vals, disp: rng.getDisplayValues(), col: col };
}

// Wywoływane z okienka: tworzy (albo aktualizuje) dokument z listami na dany dzień.
function makeLists(day) {
  day = String(day || '');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) throw new Error('Nieprawidłowy dzień.');
  const s = settings_();
  if (!s.rok) throw new Error('W zakładce „Ustawienia” brakuje roku.');
  const list = visits_().filter(v => v.day === day);
  if (!list.length) throw new Error('Na ten dzień nie ma wizyt.');

  // Strony według kolejności księży w "Ustawieniach"; wizyty bez księdza na końcu.
  const order = priests_();
  const groups = Object.create(null);
  list.forEach(v => { (groups[v.ksiadz] = groups[v.ksiadz] || []).push(v); });
  const pos = n => (n === '' ? 1e6 : order.indexOf(n) === -1 ? 1e5 : order.indexOf(n));
  const names = Object.keys(groups).sort((a, b) => pos(a) - pos(b) || a.localeCompare(b, 'pl'));

  const doc = openDoc_(s, day);
  const failed = fillDoc_(doc, s, day, names, groups);
  const url = doc.getUrl(), docName = doc.getName();
  doc.saveAndClose();

  const warnings = [];
  const notPlanned = list.filter(v => [PLANNED, 'Po wizycie', 'Nie zastano'].indexOf(v.status) === -1).length;
  const noPriest = (groups[''] || []).length;
  const noHour = list.filter(v => minutes_(v.godzina) === Infinity).length;
  if (notPlanned) warnings.push(notPlanned + ' ' + plural_(notPlanned, 'zgłoszenie ma', 'zgłoszenia mają', 'zgłoszeń ma') +
    ' datę, ale nie ma statusu „Zaplanowane”: na stronie parafii nie widać ich terminu.');
  if (noPriest) warnings.push(noPriest + ' ' + plural_(noPriest, 'mieszkanie', 'mieszkania', 'mieszkań') +
    ' bez przydzielonego księdza (osobna strona na końcu).');
  if (noHour) warnings.push(noHour + ' ' + plural_(noHour, 'mieszkanie', 'mieszkania', 'mieszkań') +
    ' bez godziny: na liście są ułożone według trasy.');
  if (failed) warnings.push('Nie udało się wyznaczyć trasy w Google Maps: kolejność według ulic i numerów, mapa może być niepełna.');
  return { url: url, name: docName, warnings: warnings };
}

function priests_() {
  const sh = ss_().getSheetByName(SETTINGS);
  if (!sh) return [];
  return sh.getRange(2, PRIESTS_COL, PRIESTS_MAX, 1).getDisplayValues()
    .map(r => String(r[0]).trim()).filter(String);
}

// Dokument na dany dzień w folderze z listami: istniejący (zostanie nadpisany) albo nowy.
// Treść dokumentu z listami: osobna strona dla każdego księdza z names. Zwraca true, gdy
// nie udało się wyznaczyć trasy.
function fillDoc_(doc, s, day, names, groups) {
  const body = doc.getBody();
  body.clear();
  body.setPageWidth(595.28).setPageHeight(841.89)
    .setMarginTop(36).setMarginBottom(36).setMarginLeft(36).setMarginRight(36);
  let failed = false;
  names.forEach(function (name, i) {
    if (i) body.appendPageBreak();
    const r = route_(groups[name], s.start);
    if (r.failed) failed = true;
    page_(body, s, day, name, groups[name], r);
  });
  // Pusty akapit, który zostaje na początku nowego / wyczyszczonego dokumentu.
  const first = body.getChild(0);
  if (body.getNumChildren() > 1 && first.getType() === DocumentApp.ElementType.PARAGRAPH &&
      first.asParagraph().getText() === '') first.removeFromParent();
  return failed;
}

function openDoc_(s, day) {
  return docIn_(folder_(s), 'Kolęda ' + day + ' (' + WEEKDAYS[dayDate_(day).getDay()] + ')');
}

// Dokument o tej nazwie w folderze: istniejący (zostanie nadpisany) albo nowy.
function docIn_(folder, name) {
  const files = folder.getFilesByName(name);
  while (files.hasNext()) {
    const f = files.next();
    if (!f.isTrashed() && f.getMimeType() === MimeType.GOOGLE_DOCS) return DocumentApp.openById(f.getId());
  }
  const doc = DocumentApp.create(name);
  DriveApp.getFileById(doc.getId()).moveTo(folder);
  return doc;
}

// Folder z "Ustawień"; gdy go nie ma, powstaje obok arkusza (z tymi samymi uprawnieniami
// co folder nadrzędny), a link trafia do "Ustawień".
function folder_(s) {
  return folderAt_(s.folder, SET_FOLDER, FOLDER_NAME, false);
}

// Folder z linku w "Ustawieniach" (klucz key) albo nowy: obok arkusza, a gdy inRoot, w "Moim dysku".
function folderAt_(link, key, name, inRoot) {
  const id = /[-\w]{25,}/.exec(link);
  if (id) {
    try {
      const f = DriveApp.getFolderById(id[0]);
      if (!f.isTrashed()) return f;
    } catch (err) {
      console.warn(err);
    }
  }
  const parents = inRoot ? null : DriveApp.getFileById(ss_().getId()).getParents();
  const parent = parents && parents.hasNext() ? parents.next() : DriveApp.getRootFolder();
  const f = parent.createFolder(name);
  setSetting_(key, f.getUrl());
  return f;
}

function setSetting_(key, value) {
  const sh = ss_().getSheetByName(SETTINGS);
  if (!sh || sh.getLastRow() < 1) return;
  const keys = sh.getRange(1, 1, sh.getLastRow(), 1).getValues();
  for (let i = 0; i < keys.length; i++) {
    if (String(keys[i][0]).trim() === key) { sh.getRange(i + 1, 2).setValue(value); return; }
  }
}

// ---------- Trasa ----------

// Kolejność wizyt jednego księdza: według godziny. Wizyta bez godziny idzie zaraz po ostatniej
// wizycie z godziną w tym samym budynku, a gdy takiej nie ma, na koniec, według trasy pieszej
// przez budynki. W budynku według numeru mieszkania.
function route_(list, start) {
  const out = { stops: [], poly: '', startLoc: null, km: 0, link: '', map: null, failed: false };
  list.forEach(function (v) {
    v.key = v.ulica + '|' + nr_(v.dom);
    v.addr = v.ulica + ' ' + v.dom + ', ' + CITY;
    v.min = minutes_(v.godzina);
  });
  const one = Object.create(null);
  list.forEach(v => { if (!(v.key in one)) one[v.key] = v; });
  const keys = Object.keys(one).sort((a, b) => cmpBuilding_(one[a], one[b]));
  let rank = Object.create(null);
  keys.forEach((k, i) => { rank[k] = i; });
  try {
    const ord = optimize_(start, keys.map(k => one[k].addr));
    if (ord) { rank = Object.create(null); ord.forEach((idx, i) => { rank[keys[idx]] = i; }); }
  } catch (err) {
    console.warn(err);
    out.failed = true;
  }
  const lastTimed = Object.create(null);
  list.forEach(v => { if (v.min !== Infinity && !(lastTimed[v.key] >= v.min)) lastTimed[v.key] = v.min; });
  list.forEach(v => { v.at = v.min !== Infinity ? v.min : v.key in lastTimed ? lastTimed[v.key] + 0.5 : Infinity; });
  list.sort((a, b) => cmpMin_(a.at, b.at) || rank[a.key] - rank[b.key] || cmpPora_(a.pora, b.pora) || cmpNr_(a.lokal, b.lokal));

  // Punkty na mapie: kolejne budynki na trasie.
  list.forEach(function (v) {
    const last = out.stops[out.stops.length - 1];
    if (!last || last.key !== v.key) {
      out.stops.push({ key: v.key, addr: v.addr, label: LABELS.charAt(out.stops.length) || '0', loc: null });
      v.first = true;
    }
    v.stop = out.stops[out.stops.length - 1];
  });
  if (!out.failed) {
    try { path_(start, out); } catch (err) { console.warn(err); out.failed = true; }
  }
  out.link = mapsLink_(start, out.stops);
  try { out.map = staticMap_(start, out); } catch (err) { console.warn(err); out.failed = true; }
  return out;
}

// Najkrótsza pętla piesza z początku trasy przez wszystkie budynki (kolejność od Google Maps).
// Zwraca kolejność indeksów albo null, gdy nie ma czego układać.
function optimize_(start, addrs) {
  const wps = start ? addrs : addrs.slice(1);
  if (wps.length < 2 || wps.length > MAX_WAYPOINTS) return null;
  const origin = start || addrs[0];
  const df = finder_().setOrigin(origin).setDestination(origin).setOptimizeWaypoints(true);
  wps.forEach(a => df.addWaypoint(a));
  const wo = directions_(df).waypoint_order;
  return start ? wo : [0].concat(wo.map(i => i + 1));
}

// Trasa w ustalonej kolejności: współrzędne punktów, linia na mapę i długość.
function path_(start, out) {
  const st = out.stops, n = st.length;
  if (!n || (!start && n < 2) || n > MAX_WAYPOINTS + 1) return;
  const addrs = st.map(x => x.addr);
  const df = finder_().setOrigin(start || addrs[0]).setDestination(addrs[n - 1]);
  (start ? addrs.slice(0, -1) : addrs.slice(1, -1)).forEach(a => df.addWaypoint(a));
  const route = directions_(df);
  const legs = route.legs;
  if (start) {
    out.startLoc = legs[0].start_location;
    st.forEach((x, i) => { x.loc = legs[i].end_location; });
  } else {
    st[0].loc = legs[0].start_location;
    for (let i = 1; i < n; i++) st[i].loc = legs[i - 1].end_location;
  }
  out.poly = route.overview_polyline ? route.overview_polyline.points : '';
  out.km = legs.reduce((sum, l) => sum + (l.distance ? l.distance.value : 0), 0) / 1000;
}

function finder_() {
  return Maps.newDirectionFinder().setMode(Maps.DirectionFinder.Mode.WALKING).setLanguage('pl').setRegion('pl');
}

function directions_(df) {
  const res = df.getDirections();
  if (!res || res.status !== 'OK' || !res.routes || !res.routes.length) {
    throw new Error('Google Maps: ' + (res ? res.status : 'brak odpowiedzi'));
  }
  return res.routes[0];
}

// Mapa do druku: P = początek trasy, potem budynki 1, 2, 3… jak w kolumnie "Pkt".
function staticMap_(start, out) {
  if (!out.stops.length) return null;
  const map = Maps.newStaticMap().setSize(MAP_W, MAP_H).setLanguage('pl')
    .setMapType(Maps.StaticMap.Type.ROADMAP);
  if (out.poly) map.addPath(out.poly);
  if (start) {
    map.setMarkerStyle(Maps.StaticMap.MarkerSize.MID, '0x555555', 'P');
    if (out.startLoc) map.addMarker(out.startLoc.lat, out.startLoc.lng); else map.addMarker(start);
  }
  out.stops.forEach(function (x) {
    map.setMarkerStyle(Maps.StaticMap.MarkerSize.MID, '0x79621C', x.label);
    if (x.loc) map.addMarker(x.loc.lat, x.loc.lng); else map.addMarker(x.addr);
  });
  return map.getBlob();
}

// Link "Otwórz trasę w Google Maps" (pieszo). Przy zbyt wielu punktach link nie powstaje.
function mapsLink_(start, stops) {
  const a = stops.map(x => x.addr);
  if (!a.length) return '';
  const mid = start ? a.slice(0, -1) : a.slice(1, -1);
  if (mid.length > LINK_WAYPOINTS) return '';
  let url = 'https://www.google.com/maps/dir/?api=1&travelmode=walking' +
    '&origin=' + encodeURIComponent(start || a[0]) + '&destination=' + encodeURIComponent(a[a.length - 1]);
  if (mid.length) url += '&waypoints=' + mid.map(encodeURIComponent).join('%7C');
  return url;
}

// ---------- Strona dokumentu ----------

function page_(body, s, day, name, list, r) {
  para_(body, 'Wizyta duszpasterska ' + s.rok, { size: 9, color: C_GREY, after: 2 });
  para_(body, cap_(longDay_(day)), { size: 18, bold: true, after: 2 });
  para_(body, name || 'Ksiądz nie przydzielony', { size: 13, bold: true, color: name ? C_GOLD : C_RED, after: 4 });
  const houses = Object.keys(list.reduce((o, v) => { o[v.key] = 1; return o; }, {})).length;
  const info = [list.length + ' ' + plural_(list.length, 'mieszkanie', 'mieszkania', 'mieszkań'),
    houses + ' ' + plural_(houses, 'budynek', 'budynki', 'budynków')];
  const timed = list.filter(v => v.min !== Infinity);
  if (timed.length) info.push('pierwsza wizyta o ' + timed[0].godzina);
  if (r.km) info.push('trasa ok. ' + String(Math.round(r.km * 10) / 10).replace('.', ',') + ' km pieszo');
  para_(body, info.join(' · '), { size: 9.5, color: C_GREY, after: 8 });

  // Komórka = lista kawałków [tekst, styl]; styl: b = pogrubienie, c = kolor, s = rozmiar.
  const head = ['Pkt', 'Godz.', 'Adres', 'Mieszkańcy', 'Telefon', 'Uwagi', '✓'];
  const widths = [24, 34, 108, 110, 78, 145, 24];
  const rows = list.map(function (v) {
    const who = v.sasiad
      ? [[v.sasiadImie || 'sąsiad (bez nazwiska)', { b: 1 }], ['\nzgłasza: ' + v.imie, { c: C_GREY }]]
      : [[v.imie, { b: 1 }]];
    const tel = v.sasiad
      ? (v.sasiadTel ? [[v.sasiadTel], ['\nzgł.: ' + v.tel, { c: C_GREY }]] : [['zgł.: ' + v.tel, { c: C_GREY }]])
      : [[v.tel]];
    const notes = [];
    const line = (t, st) => { if (notes.length) notes.push(['\n']); notes.push([t, st]); };
    if (v.dluzsze) line('Dłuższe spotkanie', { b: 1 });
    if (v.min === Infinity && v.pora && v.pora !== 'Obojętnie') line('Pora: ' + v.pora);
    if (v.uwagi) line(v.uwagi);
    if (v.uwagiK) { line('Kancelaria: ', { b: 1 }); notes.push([v.uwagiK]); }
    return [
      [[v.first ? v.stop.label : '', { b: 1, s: 11, c: C_GOLD }]],
      [[v.godzina, { b: 1 }]],
      [[v.ulica + ' ' + v.dom + (v.lokal ? ' m. ' + v.lokal : ''), { b: 1 }]],
      who, tel, notes, [['']]
    ];
  });
  const t = body.appendTable([head].concat(rows.map(r => r.map(c => c.map(x => x[0]).join('')))));
  t.setBorderWidth(0.5).setBorderColor('#999999');
  widths.forEach((w, i) => t.setColumnWidth(i, w));
  let zebra = false;
  for (let i = 0; i <= rows.length; i++) {
    const row = t.getRow(i);
    if (i && list[i - 1].first && i > 1) zebra = !zebra;
    for (let j = 0; j < head.length; j++) {
      const cell = row.getCell(j);
      cell.setPaddingTop(3).setPaddingBottom(3).setPaddingLeft(4).setPaddingRight(4)
        .setVerticalAlignment(DocumentApp.VerticalAlignment.TOP);
      const text = cell.editAsText();
      text.setFontSize(9).setBold(false).setForegroundColor('#000000');
      if (!i) {
        cell.setBackgroundColor(C_HEAD);
        text.setBold(true).setFontSize(8.5);
        continue;
      }
      if (zebra) cell.setBackgroundColor(C_ZEBRA);
      let at = 0;
      rows[i - 1][j].forEach(function (x) {
        const len = x[0].length, st = x[1];
        if (len && st) {
          if (st.b) text.setBold(at, at + len - 1, true);
          if (st.c) text.setForegroundColor(at, at + len - 1, st.c);
          if (st.s) text.setFontSize(at, at + len - 1, st.s);
        }
        at += len;
      });
    }
  }

  if (r.map) {
    para_(body, 'Trasa', { size: 11, bold: true, before: 12, after: 4 });
    body.appendImage(r.map).setWidth(PAGE_W).setHeight(Math.round(PAGE_W * MAP_H / MAP_W));
    para_(body, (s.start ? 'P – początek trasy (' + s.start + '). ' : '') +
      'Numery budynków jak w kolumnie „Pkt”.', { size: 8.5, color: C_GREY, before: 2 });
  }
  if (r.link) {
    para_(body, 'Otwórz trasę w Google Maps (pieszo)', { size: 9.5, color: C_GOLD, before: 6 }).setLinkUrl(r.link);
  }
  para_(body, 'Lista zawiera dane osobowe parafian: tylko do użytku podczas wizyty duszpasterskiej. ' +
    'Po kolędzie zwróć ją do kancelarii albo zniszcz.', { size: 8, color: C_GREY, before: 12 });
}

function para_(body, text, o) {
  const p = body.appendParagraph(text);
  p.setHeading(DocumentApp.ParagraphHeading.NORMAL).setSpacingBefore(o.before || 0).setSpacingAfter(o.after || 0);
  p.editAsText().setFontSize(o.size || 10).setBold(!!o.bold).setForegroundColor(o.color || '#000000');
  return p;
}

// ---------- Arkusze księży (menu "Kolęda" -> "Arkusze księży: utwórz / odśwież") ----------
//
// Każdy ksiądz ma osobny arkusz Google udostępniony tylko jego kontu: widzi wyłącznie swoje
// zgłoszenia. Dane z formularza są chronione, ksiądz wpisuje tylko datę, godzinę, status
// i uwagi. Co 10 minut skrypt przenosi te wpisy do zakładki zgłoszeń, a zmiany kancelarii
// (i nowe zgłoszenia) do arkuszy księży. Ukryta zakładka "Synchronizacja" pamięta stan
// z ostatniego razu: dzięki niej wiadomo, kto co zmienił. Gdy w tych samych 10 minutach
// tę samą komórkę zmienią i kancelaria, i ksiądz, zostaje wpis kancelarii.

const P_SHEET = 'Wizyty';
// Kolumny do "Uwag kancelarii" są zablokowane przy przewijaniu w bok; "Mieszkańcy" i "Telefon"
// chowają się pod nimi, gdy ksiądz przewija do daty.
// Ukryta w arkuszu księdza: godzina wyliczona przez skrypt. Gdy równa godzinie wizyty, ta jest
// wyliczona (szara); ręczna zmiana godziny sprawia, że już nie jest.
const COL_AUTO = 'Godzina wyliczona';
const P_HEAD = ['Ulica', 'Nr domu', 'Nr mieszkania', 'Pora odwiedzin', 'Dłuższe spotkanie', 'Uwagi do parafii',
  'Uwagi kancelarii', 'Mieszkańcy', 'Telefon', 'Data wizyty', 'Godzina wizyty', 'Czas wizyty', 'Status', COL_UK, COL_ID, COL_AUTO];
const P_WIDTH = { 'Ulica': 110, 'Nr domu': 55, 'Nr mieszkania': 60, 'Pora odwiedzin': 150, 'Dłuższe spotkanie': 75,
  'Uwagi do parafii': 190, 'Uwagi kancelarii': 170, 'Mieszkańcy': 160, 'Telefon': 115, 'Data wizyty': 95,
  'Godzina wizyty': 75, 'Czas wizyty': 80, 'Status': 115, [COL_UK]: 220, [COL_ID]: 60, [COL_AUTO]: 60 };
// Pola, które wpisuje ksiądz (kolumny obok siebie w P_HEAD): [klucz, nagłówek w obu arkuszach].
const P_FIELDS = [['data', 'Data wizyty'], ['godz', 'Godzina wizyty'], ['czas', 'Czas wizyty'], ['status', 'Status'], ['uwagi', COL_UK]];
const HOUR_NOTE = 'Wybierz z listy albo wpisz (np. 9.30). Kolejne mieszkania tego dnia bez godziny dostaną ją same, ' +
  'po kolei, jak w arkuszu: ta godzina + czas wizyty; mieszkania „po południu” nie wcześniej niż 16:00. Wyliczone godziny są szare i przesuwają się, gdy zmienisz godzinę przed nimi; ' +
  'godzina wpisana przez Ciebie (czarna) nie zmienia się sama, a od niej liczą się następne. Usuń godzinę, żeby znów ' +
  'liczyła się sama. Na żółto: poza porą, o którą prosili mieszkańcy (tylko ostrzeżenie). Dwa mieszkania o tej samej ' +
  'godzinie tego samego dnia nie przejdą.';
const MAIN_HOUR_NOTE = 'Wybierz z listy albo wpisz (np. 9.30). Mieszkania księdza bez godziny dostają ją same: po kolei ' +
  '(w dniu: przed południem, obojętnie, po południu; w porze według adresu) od godziny wpisanej wcześniej tego dnia, ' +
  '+ czas wizyty; „po południu” nie wcześniej niż 16:00. Godzina wpisana ręcznie nie zmienia się sama. Na żółto: poza ' +
  'porą, o którą prosili mieszkańcy. Ten sam ksiądz nie może mieć dwóch mieszkań o tej samej godzinie tego samego dnia.';
const CZAS_NOTE = 'Ile trwa wizyta. Puste = 15 min (przy „Dłuższym spotkaniu” 30 min). Od tego zależy godzina ' +
  'następnego mieszkania.';
const SYNC_SHEET = 'Synchronizacja';   // ukryta: stan po ostatniej synchronizacji
const SYNC_HEAD = ['ID', 'Data wizyty', 'Godzina wizyty', 'Status', COL_UK, 'Ksiądz z ulic', 'Godzina wyliczona', 'Czas wizyty'];
const SYNC_MINUTES = 10;
const P_FOLDER_NAME = 'Kolęda – arkusze księży (nie udostępniać)';
const R_SHEET = 'Trasa';   // zakładka w arkuszu księdza: dni i "Utwórz trasę"
const R_HEAD = ['Dzień', 'Mieszkań', 'Utwórz trasę', 'Trasa', 'Utworzona'];
const MAIN_NEEDS = ['Ulica', 'Nr domu', 'Status', 'Data wizyty', 'Godzina wizyty', 'Czas wizyty', 'Ksiądz', COL_UK, COL_ID];

// Z menu: zakłada brakujące arkusze, udostępnia je księżom, synchronizuje
// i włącza synchronizację co 10 minut.
function makePriestSheets() {
  const ui = SpreadsheetApp.getUi();
  PropertiesService.getScriptProperties().setProperty('mainId', ss_().getId());
  const text = sync_('manual');
  if (!ScriptApp.getProjectTriggers().some(t => t.getHandlerFunction() === 'syncPriests')) {
    ScriptApp.newTrigger('syncPriests').timeBased().everyMinutes(SYNC_MINUTES).create();
  }
  ui.alert('Arkusze księży', text, ui.ButtonSet.OK);
}

// Wyzwalacz czasowy (zakłada go makePriestSheets). Niczego nie udostępnia i nie zakłada.
function syncPriests() {
  openMain_();
  sync_('auto');
}

// Wyzwalacz "przy edycji" arkusza księdza (zakłada go makePriestSheets): synchronizacja od razu,
// żeby wyliczone godziny i status pojawiły się po kilku sekundach.
function onPriestEdit(e) {
  openMain_();
  const sh = e && e.range ? e.range.getSheet() : null;
  if (sh && sh.getName() === R_SHEET) { routeRequest_(e, sh); return; }
  try { hint_(e); } catch (err) { console.warn(err); }
  try { priestClash_(e, sh); } catch (err) { console.warn(err); }
  // Godziny od razu w arkuszu księdza; pełna synchronizacja (kilka sekund) idzie potem.
  try { quickHours_(e, sh); SpreadsheetApp.flush(); } catch (err) { console.warn(err); }
  sync_('edit');
}

// Arkusz główny. Wyzwalacz arkusza księdza otwiera go po ID zapisanym przy tworzeniu arkuszy.
let MAIN_SS = null;
function ss_() { return MAIN_SS || SpreadsheetApp.getActiveSpreadsheet(); }
function openMain_() {
  const id = PropertiesService.getScriptProperties().getProperty('mainId');
  if (!id) return;
  try { MAIN_SS = SpreadsheetApp.openById(id); } catch (err) { console.warn(err); }
}
// Jedna synchronizacja (i sortowanie, i tworzenie trasy) naraz, niezależnie od tego, skąd ruszyła:
// menu, wyzwalacz arkusza księdza czy co 10 minut. Znacznik w ScriptProperties, zmieniany pod
// krótką blokadą skryptu (formularz na stronie korzysta z tej samej blokady i nie czeka na
// synchronizację). Znacznik starszy niż 6 minut (limit czasu wykonania) uznajemy za porzucony.
function lock_() {
  const props = PropertiesService.getScriptProperties();
  let held = false;
  return {
    tryLock: function (ms) {
      const end = Date.now() + ms;
      for (;;) {
        const l = LockService.getScriptLock();
        if (l.tryLock(Math.max(Math.min(end - Date.now(), 5000), 1))) {
          try {
            const t = Number(props.getProperty('syncBusy') || 0);
            if (!t || Date.now() - t > 6 * 60 * 1000) {
              props.setProperty('syncBusy', String(Date.now()));
              held = true;
              return true;
            }
          } finally {
            l.releaseLock();
          }
        }
        if (Date.now() >= end) return false;
        Utilities.sleep(250);
      }
    },
    releaseLock: function () {
      if (held) props.deleteProperty('syncBusy');
      held = false;
    }
  };
}

// mode: 'manual' (menu), 'auto' (co 10 minut), 'edit' (zmiana w arkuszu księdza).
// Zmiana w trakcie synchronizacji zostawia znacznik "pending": trwająca synchronizacja
// robi wtedy jeszcze jedno przejście (najwyżej 3), zamiast kolejki wielu uruchomień.
function sync_(mode) {
  const props = PropertiesService.getScriptProperties();
  if (mode === 'edit') props.setProperty('pending', '1');
  const lock = lock_();
  if (!lock.tryLock(mode === 'manual' ? 30000 : mode === 'edit' ? 3000 : 1000)) {
    if (mode === 'manual') throw new Error('Synchronizacja właśnie trwa. Spróbuj za minutę.');
    return '';
  }
  try {
    if (mode === 'edit') props.deleteProperty('pending');
    const text = syncLocked_(mode === 'manual', mode === 'edit');
    for (let i = 0; i < 3 && props.getProperty('pending'); i++) {
      props.deleteProperty('pending');
      syncLocked_(false, true);
    }
    return text;
  } finally {
    lock.releaseLock();
  }
}

// force: bez sprawdzania, czy pliki się zmieniły.
function syncLocked_(manual, force) {
  const ss = ss_();
  const props = PropertiesService.getScriptProperties();
  const reg = JSON.parse(props.getProperty('priestFiles') || '{}');   // id pliku -> { name, email, rok }
  const started = Date.now();
  const s = settings_();
  if (!s.rok) {
    if (manual) throw new Error('W zakładce „Ustawienia” brakuje roku.');
    return '';
  }
  if (manual) {
    // Pliki i wyzwalacz należą do jednego konta: właściciela arkusza.
    const owner = ss.getOwner(), me = Session.getEffectiveUser().getEmail();
    if (owner && me && owner.getEmail() !== me) {
      throw new Error('Arkusze księży tworzy tylko właściciel arkusza (' + owner.getEmail() + ').');
    }
  }
  const mine = Object.keys(reg).filter(id => reg[id].rok === s.rok);
  if (!manual) {
    if (!mine.length) return '';
    // Nic się nie zmieniło od ostatniego razu: nie otwieramy arkuszy.
    const last = Number(props.getProperty('lastSync') || 0);
    if (!force && last && !changedSince_([ss.getId()].concat(mine), last)) return '';
  }

  let d = yearData_(s.rok);
  if (d && (MAIN_NEEDS.some(h => d.col[h] === undefined) || d.col['Dalej od tej godziny'] !== undefined)) {
    prepare_(d.sh);
    d = yearData_(s.rok);
  }
  if (!d || MAIN_NEEDS.some(h => d.col[h] === undefined)) {
    if (manual) throw new Error('Brak zgłoszeń albo kolumn w zakładce „' + PREFIX + s.rok + '”. Uruchom funkcję setup.');
    return '';
  }

  const warnings = [];
  const priests = priestRows_();
  const pod = podzial_(priests, warnings);
  ensureIds_(d);
  const rows = mainRows_(d);
  const snap = readSnap_(ss);

  // 1. Wpisy księży -> zakładka zgłoszeń.
  const open = Object.create(null);     // id pliku -> zakładka "Wizyty"
  const byName = Object.create(null);   // ksiądz -> id jego pliku (bieżący rok)
  let pulled = 0;
  mine.forEach(function (fid) {
    const name = reg[fid].name;
    if (!(name in byName)) byName[name] = fid;
    const sh = priestSheet_(fid);
    if (!sh) { warnings.push('Nie udało się otworzyć arkusza: ' + name + '.'); return; }
    open[fid] = sh;
    pulled += pull_(sh, rows, snap, name);
  });

  // 2. Ksiądz z "Podziału kolędy", gdy kolumna "Ksiądz" jest pusta albo wpisał ją wcześniej skrypt
  //    (ręcznie wybranego księdza skrypt nie zmienia).
  Object.keys(rows).forEach(function (id) {
    const r = rows[id];
    r.auto = ownerOf_(pod, r.ulica, r.dom);
    const prev = snap[id] ? snap[id].auto : undefined;
    if ((r.ksiadz === '' || r.ksiadz === prev) && r.ksiadz !== r.auto) {
      r.ksiadz = r.auto;
      r.dirty.ksiadz = true;
    }
  });
  markAuto_(rows, snap);
  dupes_(rows, snap, warnings);
  hours_(rows);
  plannedRule_(rows, snap);
  writeMain_(d, rows);

  // 3. Zakładka zgłoszeń -> arkusze księży.
  const list = Object.create(null);   // ksiądz -> jego zgłoszenia (dzień po dniu, potem bez daty)
  Object.keys(rows).forEach(function (id) {
    const r = rows[id];
    if (r.ksiadz) (list[r.ksiadz] = list[r.ksiadz] || []).push(r);
  });
  Object.keys(list).forEach(k => list[k].sort(cmpPlan_));
  const pushed = Object.create(null);   // ksiądz -> arkusz zsynchronizowany
  const report = [];
  if (manual) {
    const folder = folderAt_(s.pfolder, SET_PFOLDER, P_FOLDER_NAME, true);
    if (!private_(folder)) {
      warnings.push('Folder „' + folder.getName() + '” jest udostępniony innym osobom: widzą one arkusze ' +
        'wszystkich księży. Odbierz dostęp do folderu (zostaw tylko siebie).');
    }
    const used = Object.create(null);
    const set = ss.getSheetByName(SETTINGS);
    priests.forEach(function (p) {
      let fid = byName[p.name];
      let sh = fid ? open[fid] : null;
      const name = 'Kolęda ' + s.rok + ' – ' + p.name;
      let fresh = false;
      if (!sh) {
        sh = newPriestFile_(name, folder);
        fid = sh.getParent().getId();
        reg[fid] = { name: p.name, email: '', rok: s.rok };
      } else {
        if (sh.getParent().getName() !== name) sh.getParent().rename(name);
        fresh = formatPriestSheet_(sh);   // układ z bieżącej wersji skryptu
      }
      routeSheet_(sh.getParent());
      used[fid] = true;
      push_(sh, list[p.name] || [], fresh);
      routeDays_(sh.getParent(), list[p.name] || []);
      pushed[p.name] = true;
      const shared = share_(fid, p, reg[fid], warnings, folder);
      const url = sh.getParent().getUrl();
      if (set && set.getRange(p.row, PRIEST_FILE_COL).getDisplayValue() !== url) set.getRange(p.row, PRIEST_FILE_COL).setValue(url);
      const n = (list[p.name] || []).length;
      report.push('• ' + p.name + ': ' + n + ' ' + plural_(n, 'mieszkanie', 'mieszkania', 'mieszkań') + ' · ' +
        (shared ? 'udostępniony: ' + shared : 'NIEUDOSTĘPNIONY'));
    });
    // Arkusze, których już nie ma w "Ustawieniach" (albo z poprzedniego roku): odbieramy dostęp.
    Object.keys(reg).forEach(function (fid) {
      if (used[fid]) return;
      const e = reg[fid];
      if (e.email) {
        try { DriveApp.getFileById(fid).removeEditor(e.email); } catch (err) { console.warn(err); }
        unshareRoutes_(folder, e.name, e.email);
      }
      warnings.push('Arkusz „' + e.name + ' (' + e.rok + ')” nie jest już używany' +
        (e.email ? ': ' + e.email + ' nie ma już do niego dostępu.' : '.'));
      delete reg[fid];
    });
    props.setProperty('priestFiles', JSON.stringify(reg));
    editTriggers_(Object.keys(reg), warnings);
  } else {
    mine.forEach(function (fid) {
      const name = reg[fid].name;
      if (open[fid] && byName[name] === fid) {
        push_(open[fid], list[name] || []);
        routeDays_(open[fid].getParent(), list[name] || []);
        pushed[name] = true;
      }
    });
  }

  // 4. Stan po synchronizacji. Zgłoszenia z arkusza, którego nie udało się otworzyć,
  //    zachowują poprzedni stan (wpisy księdza zostaną pobrane następnym razem).
  const out = Object.keys(rows).map(function (id) {
    const r = rows[id];
    const b = r.ksiadz in byName && !pushed[r.ksiadz] && snap[id] ? snap[id] : r;
    return [id, b.data, b.godz, b.status, b.uwagi, r.auto, b === r ? r.autoGodz : b.autoGodz, b.czas];
  });
  writeSnap_(ss, out, snap);
  props.setProperty('lastSync', String(started));
  if (!manual) return '';

  const none = Object.keys(rows).filter(id => !rows[id].ksiadz).length;
  if (none) warnings.push(none + ' ' + plural_(none, 'mieszkanie nie ma', 'mieszkania nie mają', 'mieszkań nie ma') +
    ' księdza: budynek bez księdza w zakładce „' + PODZIAL + '” (kolumna „Ksiądz” pusta).');
  const names = priests.map(p => p.name);
  const other = Object.keys(list).filter(k => names.indexOf(k) === -1);
  if (other.length) warnings.push('Ksiądz spoza listy w „Ustawieniach”: ' + other.join(', ') + ' (bez arkusza).');
  if (!priests.length) report.push('W „Ustawieniach” (kolumna „Księża”) nie ma jeszcze księży.');
  return report.join('\n') +
    (pulled ? '\n\nPobrano od księży: ' + pulled + ' ' + plural_(pulled, 'zmianę', 'zmiany', 'zmian') + '.' : '') +
    '\n\nLinki do arkuszy: „Ustawienia”, kolumna „Arkusz księdza”. Zmiany od księży i nowe zgłoszenia ' +
    'są przenoszone automatycznie co ' + SYNC_MINUTES + ' minut.' +
    (warnings.length ? '\n\nUwaga:\n• ' + warnings.join('\n• ') : '');
}

// Godzina wyliczona przez skrypt (szara): pusta albo taka, jaką skrypt wpisał ostatnio.
// Każdą inną wpisał ktoś ręcznie.
function markAuto_(rows, snap) {
  Object.keys(rows).forEach(function (id) {
    const r = rows[id], was = snap[id] ? snap[id].autoGodz : '';
    r.isAuto = r.godz === '' || (was !== '' && r.godz === was) || (r.pAuto === true && r.dirty.godz === true);
    r.autoGodz = r.isAuto ? r.godz : '';
  });
}

// Godziny dnia (mieszkania jednego księdza w kolejności trasy):
// - godzina wpisana ręcznie zostaje; od niej liczą się następne mieszkania;
// - kolejność jak w arkuszu księdza (cmpDay_): przed południem, obojętnie, po południu;
// - mieszkanie z godziną wyliczoną albo pustą dostaje: koniec poprzedniej wizyty (godzina + czas
//   wizyty), z pominięciem czasu zajętego przez inne wizyty tego dnia; "po południu" nie przed 16:00;
// - przed pierwszą ręczną godziną dnia i po 22:00 skrypt godzin nie wpisuje.
// Minionych dni nie zmieniamy.
function hours_(rows) {
  const today = day_(new Date());
  const days = Object.create(null);
  const set = (r, v) => { if (r.godz !== v) { r.godz = v; r.dirty.godz = true; } r.autoGodz = v; };
  Object.keys(rows).forEach(function (id) {
    const r = rows[id];
    if (r.data && r.data < today) return;
    if (r.ksiadz && r.data && r.status !== 'Odwołane') {
      const k = r.ksiadz + '|' + r.data;
      (days[k] = days[k] || []).push(r);
    } else if (r.isAuto) {
      set(r, '');
    }
  });
  Object.keys(days).forEach(function (k) {
    const list = days[k].sort(cmpDay_);
    const busy = list.filter(r => !r.isAuto && minutes_(r.godz) !== Infinity)
      .map(r => [minutes_(r.godz), minutes_(r.godz) + dur_(r)]);
    let t = null;
    list.forEach(function (r) {
      if (!r.isAuto) {
        if (minutes_(r.godz) !== Infinity) t = minutes_(r.godz) + dur_(r);
        return;
      }
      if (t === null || t > LAST_MIN) { set(r, ''); return; }
      if (poraRank_(r.pora) === 2) t = Math.max(t, PM_MIN);   // "po południu": nie przed 16:00
      const d = dur_(r);
      for (let moved = true; moved;) {
        moved = false;
        busy.forEach(b => { if (t < b[1] && t + d > b[0]) { t = b[1]; moved = true; } });
      }
      if (t > LAST_MIN) { set(r, ''); return; }
      set(r, hhmm_(t));
      busy.push([t, t + d]);
      t += d;
    });
  });
}

// Czas wizyty jako "N min" z listy; inny albo pusty = domyślny (15 min, przy "Dłuższym spotkaniu" 30).
function czas_(v, dluzsze) {
  const m = parseInt(tx_(v), 10);
  return (DURATIONS.indexOf(m + ' min') !== -1 ? m : dluzsze === 'Tak' ? 30 : 15) + ' min';
}
function dur_(r) {
  return parseInt(r.czas, 10) || STEP_MIN;
}

// Ten sam ksiądz nie może mieć dwóch mieszkań o tej samej godzinie tego samego dnia (godziny
// wpisane ręcznie; wyliczone same omijają zajęty czas). Gdy taki konflikt powstał w tej
// synchronizacji, zmiana terminu wraca do poprzedniego stanu; zostaje mieszkanie, które miało
// ten termin wcześniej.
function dupes_(rows, snap, warnings) {
  const key = r => (r.ksiadz && !r.isAuto ? slotKey_(r.ksiadz, r.data, r.godz, r.status) : '');
  const old = id => snap[id] && snap[id].godz !== snap[id].autoGodz ?
    key({ ksiadz: rows[id].ksiadz, data: snap[id].data, godz: snap[id].godz, status: snap[id].status }) : '';
  const groups = Object.create(null);
  Object.keys(rows).forEach(function (id) {
    const k = key(rows[id]);
    if (k) (groups[k] = groups[k] || []).push(id);
  });
  Object.keys(groups).forEach(function (k) {
    const ids = groups[k];
    if (ids.length < 2) return;
    const had = ids.filter(id => old(id) === k);
    const stay = had.length ? had : [ids.slice().sort((a, b) => cmpVisit_(rows[a], rows[b]))[0]];
    ids.forEach(function (id) {
      if (stay.indexOf(id) !== -1) return;
      const r = rows[id], s = snap[id] || { data: r.data, godz: '', status: r.status, autoGodz: '' };
      const was = { data: r.data, godz: r.godz, status: r.status };
      r.data = s.data; r.godz = s.godz;
      if (key(r) === k) r.status = s.status;
      if (key(r) === k) r.godz = '';
      r.isAuto = r.godz === '' || r.godz === s.autoGodz;
      r.autoGodz = r.isAuto ? r.godz : '';
      Object.keys(was).forEach(f => { if (r[f] !== was[f]) r.dirty[f] = true; });
      warnings.push(r.ulica + ' ' + r.dom + (r.lokal ? '/' + r.lokal : '') + ': godzina ' + k.split('|')[2] +
        ' tego dnia była już zajęta, termin wrócił do poprzedniego.');
    });
  });
}

// Klucz terminu "ksiądz|dzień|godzina"; pusty, gdy brak dnia lub godziny albo wizyta jest odwołana.
function slotKey_(who, day, godz, status) {
  const g = hourText_(godz);
  return day && g && tx_(status) !== 'Odwołane' ? who + '|' + day + '|' + g : '';
}

// Godzina jako tekst "gg:mm" ("9", "9:30", "9.30", "930" -> "09:30"); inny zapis zostaje bez zmian.
function hourText_(v) {
  const t = tx_(v), m = /^(\d{1,2})(?:[:.,]?(\d{2}))?(?::00)?$/.exec(t);
  const mm = m ? m[2] || '00' : '';
  return m && +m[1] < 24 && +mm < 60 ? m[1].padStart(2, '0') + ':' + mm : t;
}

// Z onEdit: wpisana godzina -> "gg:mm" z listy ("9.30" -> "09:30"); inna wraca do poprzedniej.
function fixHours_(e, sh, r1, n, cg) {
  const rg = e.range;
  if (cg < rg.getColumn() || cg > rg.getLastColumn()) return '';
  const one = rg.getNumRows() === 1 && rg.getNumColumns() === 1;
  let msg = '';
  sh.getRange(r1, cg, n, 1).getDisplayValues().forEach(function (x, i) {
    const t = tx_(x[0]);
    if (!t) return;
    const h = hourText_(t);
    if (HOURS.indexOf(h) !== -1) { if (h !== x[0]) sh.getRange(r1 + i, cg).setValue(h); return; }
    sh.getRange(r1 + i, cg).setValue(one && e.oldValue !== undefined ? e.oldValue : '');
    msg = 'Godzina „' + t + '”: wybierz z listy (08:00–22:00 co 15 minut).';
  });
  return msg;
}

// Z onEdit: termin zajęty już przez inne mieszkanie tego samego księdza. rows: wszystkie wiersze
// danych (od 2.) jako { key, adr }; edytowane wiersze r1..r1+n-1. Godzina wraca do poprzedniej
// (przy zmianie samej godziny), w innym przypadku zostaje pusta. Zwraca komunikat albo ''.
function clash_(e, sh, rows, r1, n, cg) {
  const one = e.range.getNumRows() === 1 && e.range.getNumColumns() === 1 && e.range.getColumn() === cg;
  let msg = '';
  for (let i = r1 - 2; i < r1 - 2 + n && i < rows.length; i++) {
    const k = rows[i].key;
    if (!k) continue;
    const j = rows.findIndex((x, q) => q !== i && x.key === k && !x.auto);
    if (j === -1) continue;
    sh.getRange(i + 2, cg).setValue(one && e.oldValue !== undefined && e.oldValue !== hourText_(k.split('|')[2]) ? e.oldValue : '');
    rows[i].key = '';
    msg = 'Godzina ' + k.split('|')[2] + ' tego dnia jest już zajęta: ' + rows[j].adr + '. Wybierz inną.';
  }
  return msg;
}

function hhmm_(m) {
  m %= 1440;
  return String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0');
}

// "Zaplanowane" tylko z datą i godziną. Taki wybór księdza bez nich jest cofany; gdy data albo
// godzina znikną, status wraca na "Nowe". Mieszkanie z nową datą i godziną dostaje "Zaplanowane".
function plannedRule_(rows, snap) {
  Object.keys(rows).forEach(function (id) {
    const r = rows[id], base = snap[id];
    const ready = !!(r.data && r.godz), changed = r.dirty.data || r.dirty.godz;
    if (r.status === PLANNED && !ready) {
      if (r.dirty.status) r.status = base && base.status !== PLANNED ? base.status : 'Nowe';
      else if (changed) { r.status = 'Nowe'; r.dirty.status = true; }
    } else if (ready && changed && (r.status === '' || r.status === 'Nowe')) {
      r.status = PLANNED;
      r.dirty.status = true;
    }
  });
}

// Podpowiedź w arkuszu księdza, gdy wybrał "Zaplanowane" bez daty (synchronizacja to cofnie).
function hint_(e) {
  if (!e || !e.range || !e.source) return;
  const cs = P_HEAD.indexOf('Status') + 1, cd = P_HEAD.indexOf('Data wizyty') + 1;
  if (e.range.getColumn() > cs || e.range.getLastColumn() < cs) return;
  const sh = e.range.getSheet(), r1 = e.range.getRow(), n = e.range.getNumRows();
  const st = sh.getRange(r1, cs, n, 1).getDisplayValues(), dt = sh.getRange(r1, cd, n, 1).getValues();
  if (st.some((x, i) => x[0] === PLANNED && !date_(dt[i][0]))) {
    e.source.toast('„Zaplanowane” wymaga daty i godziny wizyty. Status wróci do poprzedniego.', 'Kolęda', 8);
  }
}

// Arkusz księdza: ta sama godzina tego samego dnia w dwóch mieszkaniach -> cofamy od razu.
function priestClash_(e, sh) {
  if (!sh || sh.getName() !== P_SHEET) return;
  const pc = h => P_HEAD.indexOf(h);
  const cd = pc('Data wizyty'), cg = pc('Godzina wizyty'), cs = pc('Status'), ca = pc(COL_AUTO);
  const rg = e.range, c1 = rg.getColumn() - 1, c2 = rg.getLastColumn() - 1;
  if (![cd, cg, cs].some(x => x >= c1 && x <= c2)) return;
  const r1 = Math.max(rg.getRow(), 2), n = rg.getLastRow() - r1 + 1, last = sh.getLastRow();
  if (n < 1 || last < 2) return;
  let msg = fixHours_(e, sh, r1, n, cg + 1);
  const rng = sh.getRange(2, 1, last - 1, P_HEAD.length);
  const v = rng.getValues(), t = rng.getDisplayValues();
  const rows = v.map((x, i) => ({
    key: slotKey_('', dayOf_(x[cd]), t[i][cg], t[i][cs]),
    auto: t[i][cg] !== '' && hourText_(t[i][ca]) === hourText_(t[i][cg]),
    adr: t[i][0] + ' ' + t[i][1] + (t[i][2] ? '/' + t[i][2] : '')
  }));
  msg = clash_(e, sh, rows, r1, n, cg + 1) || msg;
  if (msg) e.source.toast(msg, 'Kolęda', 8);
}

// Arkusz księdza, od razu po jego zmianie (bez otwierania arkusza głównego): godziny wyliczone
// tak samo jak w hours_, status "Zaplanowane", gdy mieszkanie ma już datę i godzinę, i kolejność
// wierszy jak przy synchronizacji (cmpPlan_: dzień po dniu, w dniu według pory).
// Godzina zmieniona teraz ręcznie przestaje być wyliczona (szara); usunięta znów liczy się sama.
// Synchronizacja pobiera potem te godziny jako wyliczone (równe kolumnie COL_AUTO).
function quickHours_(e, sh) {
  if (!sh || sh.getName() !== P_SHEET || !e.range) return;
  const pc = h => P_HEAD.indexOf(h);
  const cg = pc('Godzina wizyty'), ca = pc(COL_AUTO), cs = pc('Status'), ci = pc(COL_ID);
  const rg = e.range, c1 = rg.getColumn() - 1, c2 = rg.getLastColumn() - 1;
  if (![pc('Data wizyty'), cg, pc('Czas wizyty'), cs].some(x => x >= c1 && x <= c2)) return;
  const last = sh.getLastRow();
  if (last < 2) return;
  const rng = sh.getRange(2, 1, last - 1, P_HEAD.length);
  const v = rng.getValues(), t = rng.getDisplayValues();
  const rows = Object.create(null);
  t.forEach(function (x, i) {
    const g = h => tx_(x[pc(h)]);
    rows[i] = {
      id: tx_(x[ci]), ulica: g('Ulica'), dom: g('Nr domu'), lokal: g('Nr mieszkania'), pora: g('Pora odwiedzin'), ksiadz: '-',
      data: dayOf_(v[i][pc('Data wizyty')]), godz: hourText_(x[cg]), status: g('Status'),
      czas: czas_(x[pc('Czas wizyty')], g('Dłuższe spotkanie')), dirty: {},
      isAuto: !tx_(x[cg]) || hourText_(x[ca]) === hourText_(x[cg])
    };
  });
  if (cg >= c1 && cg <= c2) {
    for (let i = Math.max(rg.getRow(), 2) - 2; i <= rg.getLastRow() - 2 && rows[i]; i++) rows[i].isAuto = !rows[i].godz;
  }
  hours_(rows);
  Object.keys(rows).forEach(function (i) {
    const r = rows[i];
    if (r.data && r.godz && (r.status === '' || r.status === 'Nowe')) r.status = PLANNED;
    else if (r.status === PLANNED && !(r.data && r.godz)) r.status = 'Nowe';
  });
  const order = Object.keys(rows).sort((a, b) => cmpPlan_(rows[a], rows[b]));
  const moved = order.some((i, k) => +i !== k);
  // Nowa kolejność: cały blok od nowa (przygotowany przed sprawdzeniem, żeby zapis szedł zaraz po nim).
  const block = moved ? order.map(function (i) {
    const r = rows[i], out = v[i].map(lit_);
    if (r.dirty.godz) out[cg] = r.godz;
    out[ca] = r.isAuto ? r.godz : '';
    out[cs] = r.status;
    return out;
  }) : null;
  // Ksiądz zmienił coś w trakcie: nic nie zapisujemy, jego zmiana uruchomi to od nowa.
  if (sh.getLastRow() !== last) return;
  const again = sh.getRange(2, 1, last - 1, P_HEAD.length).getDisplayValues();
  if (again.some((x, i) => x.some((y, j) => y !== t[i][j]))) return;
  if (block) { rng.setValues(block); return; }
  Object.keys(rows).forEach(function (i) {
    const r = rows[i], row = +i + 2;
    if (r.godz !== tx_(t[i][cg]) && r.dirty.godz) sh.getRange(row, cg + 1).setValue(r.godz);
    const flag = r.isAuto ? r.godz : '';
    if (flag !== tx_(t[i][ca])) sh.getRange(row, ca + 1).setValue(flag);
    if (r.status !== tx_(t[i][cs])) sh.getRange(row, cs + 1).setValue(r.status);
  });
}

// Wyzwalacze "przy edycji" arkuszy księży: dokładnie jeden na każdy arkusz w użyciu.
function editTriggers_(fids, warnings) {
  const have = Object.create(null);
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (t.getHandlerFunction() !== 'onPriestEdit') return;
    const id = t.getTriggerSourceId();
    if (fids.indexOf(id) === -1 || have[id]) ScriptApp.deleteTrigger(t);
    else have[id] = true;
  });
  fids.forEach(function (fid) {
    if (have[fid]) return;
    try {
      ScriptApp.newTrigger('onPriestEdit').forSpreadsheet(fid).onEdit().create();
    } catch (err) {
      console.warn(err);
      warnings.push('Nie udało się włączyć natychmiastowej synchronizacji jednego z arkuszy (limit wyzwalaczy): ' +
        'jego zmiany przejdą co ' + SYNC_MINUTES + ' minut.');
    }
  });
}

// Zakładka zgłoszeń (z onEdit): ten sam ksiądz, ten sam dzień i godzina w dwóch mieszkaniach -> cofamy.
function guardHour_(e, sh) {
  const head = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0].map(h => String(h).trim());
  const c = h => head.indexOf(h);
  const cs = c('Status'), cd = c('Data wizyty'), cg = c('Godzina wizyty'), ck = c('Ksiądz'), ci = c(COL_ID);
  if (cs < 0 || cd < 0 || cg < 0 || ck < 0) return;
  const rg = e.range, c1 = rg.getColumn() - 1, c2 = rg.getLastColumn() - 1;
  if (![cs, cd, cg, ck].some(x => x >= c1 && x <= c2)) return;
  const r1 = Math.max(rg.getRow(), 2), n = rg.getLastRow() - r1 + 1, last = sh.getLastRow();
  if (n < 1 || last < 2) return;
  let msg = fixHours_(e, sh, r1, n, cg + 1);
  const rng = sh.getRange(2, 1, last - 1, head.length);
  const v = rng.getValues(), t = rng.getDisplayValues();
  const snap = ci < 0 ? {} : readSnap_(ss_());   // godziny wyliczone przez skrypt nie blokują
  const rows = v.map(function (x, i) {
    const b = ci < 0 ? null : snap[tx_(t[i][ci])];
    return {
      key: tx_(t[i][ck]) ? slotKey_(tx_(t[i][ck]), dayOf_(x[cd]), t[i][cg], t[i][cs]) : '',
      auto: !!(b && b.autoGodz && b.autoGodz === hourText_(t[i][cg])),
      adr: [t[i][c('Ulica')], t[i][c('Nr domu')]].join(' ') + (t[i][c('Nr mieszkania')] ? '/' + t[i][c('Nr mieszkania')] : '')
    };
  });
  msg = clash_(e, sh, rows, r1, n, cg + 1) || msg;
  if (msg) ss_().toast(msg, 'Kolęda', 8);
}

// Zakładka zgłoszeń (z onEdit): "Zaplanowane" bez daty albo godziny wraca do poprzedniej wartości
// (albo "Nowe"); gdy z zaplanowanej wizyty zniknie data lub godzina, status zmienia się na "Nowe".
function guardPlanned_(e, sh) {
  const head = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0];
  const cs = head.indexOf('Status') + 1, cd = head.indexOf('Data wizyty') + 1, cg = head.indexOf('Godzina wizyty') + 1;
  if (!cs || !cd || !cg) return;
  const rg = e.range, c1 = rg.getColumn(), c2 = rg.getLastColumn();
  if (![cs, cd, cg].some(c => c >= c1 && c <= c2)) return;
  const r1 = Math.max(rg.getRow(), 2), n = rg.getLastRow() - r1 + 1;
  if (n < 1) return;
  const st = sh.getRange(r1, cs, n, 1).getDisplayValues(), dt = sh.getRange(r1, cd, n, 1).getValues();
  const gd = sh.getRange(r1, cg, n, 1).getDisplayValues();
  const one = rg.getNumRows() === 1 && rg.getNumColumns() === 1 && c1 === cs;
  let fixed = 0;
  for (let i = 0; i < n; i++) {
    if (String(st[i][0]).trim() !== PLANNED || (date_(dt[i][0]) && String(gd[i][0]).trim())) continue;
    sh.getRange(r1 + i, cs).setValue(one && e.oldValue && e.oldValue !== PLANNED ? e.oldValue : 'Nowe');
    fixed++;
  }
  if (fixed) ss_().toast('„Zaplanowane” wymaga wpisanej daty i godziny wizyty.', 'Kolęda', 6);
}

// Z menu: sortuje zakładkę zgłoszeń: ulica (jak na liście w formularzu), nr domu, pora odwiedzin, nr mieszkania.
// Sortują się całe wiersze (z kolorami), według kolejności zapisanej w pomocniczej kolumnie.
function sortMain() {
  const d = yearData_(settings_().rok);
  if (!d) { SpreadsheetApp.getUi().alert('Brak zgłoszeń do posortowania.'); return; }
  const lock = lock_();
  if (!lock.tryLock(30000)) throw new Error('Trwa synchronizacja z arkuszami księży. Spróbuj za minutę.');
  try {
    const sh = d.sh, c = d.col, n = d.vals.length - 1, w = d.vals[0].length;
    const g = (i, h) => (c[h] === undefined ? '' : String(d.disp[i][c[h]]).trim());
    const st = u => (STREETS.indexOf(u) === -1 ? STREETS.length : STREETS.indexOf(u));
    const idx = [];
    for (let i = 1; i <= n; i++) idx.push(i);
    idx.sort(function (a, b) {
      const ua = g(a, 'Ulica'), ub = g(b, 'Ulica');
      if (!ua !== !ub) return ua ? -1 : 1;
      return st(ua) - st(ub) || ua.localeCompare(ub, 'pl') || cmpNr_(g(a, 'Nr domu'), g(b, 'Nr domu')) ||
        cmpPora_(g(a, 'Pora odwiedzin'), g(b, 'Pora odwiedzin')) || cmpNr_(g(a, 'Nr mieszkania'), g(b, 'Nr mieszkania')) || a - b;
    });
    const rank = [];
    idx.forEach((i, k) => { rank[i - 1] = [k + 1]; });
    const added = sh.getMaxColumns() < w + 1;
    if (added) sh.insertColumnAfter(w);
    const key = sh.getRange(2, w + 1, n, 1).setNumberFormat('0').setValues(rank);
    sh.getRange(2, 1, n, w + 1).sort(w + 1);
    if (added) sh.deleteColumn(w + 1); else key.clearContent();
  } finally {
    lock.releaseLock();
  }
  ss_().toast('Posortowano: ulica → nr domu → pora odwiedzin → nr mieszkania.', 'Kolęda', 5);
}

// Księża z "Ustawień": nazwisko, konto Google, wiersz.
function priestRows_() {
  const sh = ss_().getSheetByName(SETTINGS);
  if (!sh) return [];
  const out = [], seen = Object.create(null);
  sh.getRange(2, PRIESTS_COL, PRIESTS_MAX, 2).getDisplayValues().forEach(function (r, i) {
    const name = r[0].trim();
    if (!name || seen[name]) return;
    seen[name] = true;
    out.push({ name: name, email: r[1].trim().toLowerCase(), row: i + 2 });
  });
  return out;
}

// Zgłoszenia bez ID (sprzed tej funkcji) i skopiowane wiersze (powtórzone ID) dostają nowe.
function ensureIds_(d) {
  const c = d.col[COL_ID], u = d.col['Ulica'];
  const seen = Object.create(null);
  let changed = false;
  for (let i = 1; i < d.vals.length; i++) {
    let id = String(d.vals[i][c]).trim();
    if (!String(d.vals[i][u]).trim() && !id) continue;
    if (!id || seen[id]) {
      id = newId_();
      d.vals[i][c] = id;
      d.disp[i][c] = id;
      changed = true;
    }
    seen[id] = true;
  }
  if (changed) {
    d.sh.getRange(2, c + 1, d.vals.length - 1, 1).setNumberFormat('@')
      .setValues(d.vals.slice(1).map(r => [r[c]]));
  }
}

function newId_() {
  return 'w' + Utilities.getUuid().replace(/-/g, '').slice(0, 11);
}

// Zgłoszenia z zakładki roku: id -> dane do arkusza księdza i pola wpisywane przez księdza.
function mainRows_(d) {
  const c = d.col, out = Object.create(null);
  for (let i = 1; i < d.vals.length; i++) {
    const g = h => (c[h] === undefined ? '' : tx_(d.disp[i][c[h]]));
    if (!g('Ulica')) continue;
    const id = String(d.vals[i][c[COL_ID]]).trim();
    const sasiad = g('Czyje mieszkanie') === SASIAD;
    out[id] = {
      id: id, ulica: g('Ulica'), dom: g('Nr domu'), lokal: g('Nr mieszkania'),
      imie: g('Zgłaszający'), tel: g('Telefon'),
      sasiad: sasiad, sasiadImie: sasiad ? g('Sąsiad') : '', sasiadTel: sasiad ? g('Telefon sąsiada') : '',
      pora: g('Pora odwiedzin'), dluzsze: g('Dłuższe spotkanie'),
      uwagiP: g('Uwagi do parafii'), uwagiK: g('Uwagi kancelarii'),
      data: dayOf_(d.vals[i][c['Data wizyty']]), godz: g('Godzina wizyty'), status: g('Status'), uwagi: g(COL_UK),
      czas: czas_(g('Czas wizyty'), g('Dłuższe spotkanie')),
      ksiadz: g('Ksiądz'), dirty: {}
    };
  }
  return out;
}

// Wpisy księdza z jego arkusza. Zmiana się liczy, gdy ksiądz zmienił pole od ostatniej
// synchronizacji, a kancelaria w tym czasie nie.
function pull_(sh, rows, snap, name) {
  const last = sh.getLastRow();
  if (last < 2) return 0;
  const rng = sh.getRange(1, 1, last, sh.getLastColumn());
  const vals = rng.getValues(), disp = rng.getDisplayValues();
  const c = Object.create(null);
  vals[0].forEach(function (h, i) { h = String(h).trim(); if (h && !(h in c)) c[h] = i; });
  if (c[COL_ID] === undefined) return 0;   // brakujące kolumny (stary układ arkusza) pomijamy
  let n = 0;
  for (let i = 1; i < vals.length; i++) {
    const id = String(vals[i][c[COL_ID]]).trim();
    const r = rows[id], base = snap[id];
    if (!r || r.ksiadz !== name) continue;
    const at = (h, f) => (c[h] === undefined ? undefined : f(c[h]));
    const p = {
      data: at('Data wizyty', j => dayOf_(vals[i][j])),
      godz: at('Godzina wizyty', j => hourText_(disp[i][j]).slice(0, 40)),
      czas: at('Czas wizyty', j => czas_(disp[i][j], r.dluzsze)),
      status: at('Status', j => tx_(disp[i][j])),
      uwagi: at(COL_UK, j => tx_(disp[i][j]).slice(0, 2000))
    };
    r.pAuto = at(COL_AUTO, j => p.godz !== '' && hourText_(disp[i][j]) === p.godz) === true;   // wyliczona w arkuszu księdza
    r.seen = p;   // push_ nie nadpisze tego, co ksiądz zmieni już po tym odczycie
    if (!base) continue;
    if (p.status && STATUSES.indexOf(p.status) === -1) p.status = base.status;
    P_FIELDS.forEach(function (f) {
      const k = f[0];
      if (p[k] !== undefined && p[k] !== base[k] && r[k] === base[k]) { r[k] = p[k]; r.dirty[k] = true; n++; }
    });
  }
  return n;
}

// Zapis zmian w zakładce zgłoszeń. Wiersze szukamy po ID tuż przed zapisem
// (kancelaria mogła w międzyczasie posortować zakładkę).
function writeMain_(d, rows) {
  const ids = Object.keys(rows).filter(id => Object.keys(rows[id].dirty).length);
  if (!ids.length) return;
  const sh = d.sh, c = d.col, last = sh.getLastRow();
  const at = Object.create(null);
  sh.getRange(1, c[COL_ID] + 1, last, 1).getValues().forEach(function (r, i) { at[String(r[0]).trim()] = i; });
  // "Ksiądz" całą kolumną naraz: przy pierwszym przydziale według ulic to setki komórek.
  const k = ids.filter(id => rows[id].dirty.ksiadz && at[id] !== undefined);
  if (k.length) {
    const rng = sh.getRange(1, c['Ksiądz'] + 1, last, 1);
    const v = rng.getValues();
    k.forEach(id => { v[at[id]][0] = rows[id].ksiadz; });
    rng.setValues(v);
  }
  ids.forEach(function (id) {
    const r = rows[id];
    if (at[id] === undefined) return;
    P_FIELDS.forEach(function (f) {
      if (!r.dirty[f[0]]) return;
      const x = r[f[0]];
      const val = f[0] === 'data' ? (x ? dayDate_(x) : '') : f[0] === 'uwagi' ? safeText_(x) : x;
      sh.getRange(at[id] + 1, c[f[1]] + 1).setValue(val);
    });
  });
}

// Wiersz arkusza księdza (kolejność jak w P_HEAD).
function priestRow_(r) {
  const who = r.sasiad ? (r.sasiadImie || 'sąsiad (bez nazwiska)') + ' (zgłasza: ' + r.imie + ')' : r.imie;
  const tel = r.sasiad ? (r.sasiadTel ? r.sasiadTel + ' (zgł.: ' + r.tel + ')' : 'zgł.: ' + r.tel) : r.tel;
  const v = { 'Ulica': r.ulica, 'Nr domu': r.dom, 'Nr mieszkania': r.lokal, 'Mieszkańcy': who, 'Telefon': tel,
    'Pora odwiedzin': r.pora, 'Dłuższe spotkanie': r.dluzsze, 'Uwagi do parafii': r.uwagiP, 'Uwagi kancelarii': r.uwagiK,
    'Data wizyty': r.data ? dayDate_(r.data) : '', 'Godzina wizyty': r.godz, 'Czas wizyty': r.czas, 'Status': r.status,
    [COL_UK]: r.uwagi, [COL_ID]: r.id, [COL_AUTO]: r.isAuto ? r.godz : '' };
  return P_HEAD.map(h => lit_(v[h]));
}

// Arkusz księdza: zapis tylko wtedy, gdy coś się zmieniło (wtedy też nie zmienia się data
// modyfikacji pliku i następne synchronizacje mogą go pominąć).
// fresh: arkusz właśnie dostał nowy układ kolumn: wiersze zapisujemy od nowa.
function push_(sh, list, fresh) {
  const W = P_HEAD.length, idc = P_HEAD.indexOf(COL_ID);
  const head = sh.getRange(1, 1, 1, W).getDisplayValues()[0].map(x => x.trim());
  if (head.join('|') !== P_HEAD.join('|')) fresh = formatPriestSheet_(sh) || true;   // układ z poprzedniej wersji
  const want = list.map(priestRow_);
  const have = Math.max(sh.getLastRow() - 1, 0);
  if (have && !fresh) {
    const rng = sh.getRange(2, 1, have, W);
    const cur = rng.getValues(), shown = rng.getDisplayValues();
    // Ksiądz zmienił pole już po odczycie (w trakcie tej synchronizacji): zostaje jego wpis,
    // a do kancelarii trafi następnym razem.
    const pos = Object.create(null), ca = P_HEAD.indexOf(COL_AUTO);
    cur.forEach(function (r, i) { pos[String(r[idc]).trim()] = i; });
    list.forEach(function (r, i) {
      const j = pos[r.id];
      if (j === undefined || !r.seen) return;
      P_FIELDS.forEach(function (f) {
        const c = P_HEAD.indexOf(f[1]);
        const now = f[0] === 'data' ? dayOf_(cur[j][c]) : f[0] === 'godz' ? hourText_(shown[j][c]).slice(0, 40)
          : f[0] === 'czas' ? czas_(shown[j][c], r.dluzsze) : f[0] === 'uwagi' ? tx_(shown[j][c]).slice(0, 2000) : tx_(shown[j][c]);
        if (now === r.seen[f[0]]) return;
        want[i][c] = f[0] === 'data' ? cur[j][c] : lit_(shown[j][c]);
        if (f[0] === 'godz') want[i][ca] = lit_(shown[j][ca]);   // razem z godziną: czy jest wyliczona
      });
    });
    const same = (i, j) => tx_(shown[i][j]) === shown_(want[i][j]);
    // Zapis tuż po ponownym odczycie; gdy ksiądz w tym czasie coś zmienił, ten zapis pomijamy
    // (kolejne przejście synchronizacji weźmie już jego zmianę).
    const untouched = () => {
      const again = rng.getDisplayValues();
      if (sh.getLastRow() - 1 === have && again.every((x, i) => x.every((y, j) => y === shown[i][j]))) return true;
      PropertiesService.getScriptProperties().setProperty('pending', '1');
      return false;
    };
    if (have === want.length && want.every((r, i) => tx_(shown[i][idc]) === r[idc])) {
      // Te same wiersze w tej samej kolejności: zapisujemy tylko komórki, które się różnią.
      const diff = [];
      want.forEach(function (r, i) {
        let a = -1, b = -1;
        r.forEach((x, j) => { if (!same(i, j)) { if (a < 0) a = j; b = j; } });
        if (a >= 0) diff.push([i, a, b]);
      });
      if (!diff.length || !untouched()) return;
      diff.forEach(d => sh.getRange(d[0] + 2, d[1] + 1, 1, d[2] - d[1] + 1).setValues([want[d[0]].slice(d[1], d[2] + 1)]));
      return;
    }
    if (!untouched()) return;
  } else if (!have && !want.length) {
    return;
  }
  if (sh.getMaxRows() < want.length + 1) {
    sh.insertRowsAfter(sh.getMaxRows(), want.length + 1 - sh.getMaxRows());
    formatPriestSheet_(sh);
  }
  if (want.length) sh.getRange(2, 1, want.length, W).setValues(want);
  if (have > want.length) sh.getRange(want.length + 2, 1, have - want.length, sh.getMaxColumns()).clearContent();
}

function priestSheet_(fid) {
  try {
    if (DriveApp.getFileById(fid).isTrashed()) return null;
    const pss = SpreadsheetApp.openById(fid);
    return pss.getSheetByName(P_SHEET) || pss.getSheets()[0];
  } catch (err) {
    console.warn(err);
    return null;
  }
}

function newPriestFile_(name, folder) {
  const pss = SpreadsheetApp.create(name);
  DriveApp.getFileById(pss.getId()).moveTo(folder);
  pss.setSpreadsheetLocale('pl_PL');
  pss.setSpreadsheetTimeZone(TZ);
  const sh = pss.getSheets()[0].setName(P_SHEET);
  formatPriestSheet_(sh);
  return sh;
}

// Nagłówki, formaty i ochrona: ksiądz zmienia tylko datę, godzinę, status i swoje uwagi.
function formatPriestSheet_(sh) {
  const W = P_HEAD.length, rows = sh.getMaxRows() - 1;
  const pc = h => P_HEAD.indexOf(h) + 1;
  const from = pc(P_FIELDS[0][1]), edit = P_FIELDS.length;
  const changed = sh.getRange(1, 1, 1, W).getDisplayValues()[0].map(x => x.trim()).join('|') !== P_HEAD.join('|');
  // Kolumna z pierwszej wersji wyliczania godzin: już niepotrzebna.
  const old = sh.getRange(1, 1, 1, sh.getMaxColumns()).getDisplayValues()[0].indexOf('Dalej od tej godziny');
  if (old !== -1) {
    sh.getProtections(SpreadsheetApp.ProtectionType.SHEET).forEach(p => p.remove());
    sh.deleteColumn(old + 1);
  }
  if (sh.getMaxColumns() < W) sh.insertColumnsAfter(sh.getMaxColumns(), W - sh.getMaxColumns());
  sh.getRange(1, 1, 1, W).setValues([P_HEAD]).setFontWeight('bold').setBackground('#e8eaed')
    .setWrap(true).setVerticalAlignment('middle');
  sh.getRange(1, from, 1, edit).setBackground('#fff2cc');
  sh.setFrozenRows(1);
  // Adres, pora i uwagi zostają na miejscu przy przewijaniu w bok.
  sh.setFrozenColumns(pc('Uwagi kancelarii'));
  sh.showColumns(1, sh.getMaxColumns());
  P_HEAD.forEach((h, i) => sh.setColumnWidth(i + 1, P_WIDTH[h]));
  sh.getRange(2, 1, rows, W).setVerticalAlignment('top').setNumberFormat('@');
  ['Mieszkańcy', 'Telefon', 'Uwagi do parafii', 'Uwagi kancelarii', COL_UK].forEach(h => sh.getRange(2, pc(h), rows, 1).setWrap(true));
  sh.getRange(2, pc('Data wizyty'), rows, 1).setNumberFormat('dd.mm.yyyy')
    .setDataValidation(SpreadsheetApp.newDataValidation().requireDate().setAllowInvalid(false).build());
  // Godzinę można też wpisać (np. 9.30): wyzwalacz zamieni ją na zapis z listy.
  sh.getRange(2, pc('Godzina wizyty'), rows, 1).setNumberFormat('@')
    .setDataValidation(SpreadsheetApp.newDataValidation().requireValueInList(HOURS, true).setAllowInvalid(true).build());
  sh.getRange(2, pc('Czas wizyty'), rows, 1).setNumberFormat('@')
    .setDataValidation(SpreadsheetApp.newDataValidation().requireValueInList(DURATIONS, true).setAllowInvalid(false).build());
  sh.getRange(1, pc('Czas wizyty')).setNote(CZAS_NOTE);
  sh.getRange(2, pc('Status'), rows, 1).setDataValidation(
    SpreadsheetApp.newDataValidation().requireValueInList(STATUSES, true).setAllowInvalid(false).build());
  sh.getRange(1, pc('Data wizyty')).setNote('Dwuklik: kalendarz. Mieszkanie z datą przechodzi do swojego dnia: wiersze ' +
    'idą dzień po dniu, w dniu najpierw „przed południem”, potem „obojętnie”, potem „po południu” (w każdej porze: ulica, ' +
    'dom, mieszkanie). Bez daty: na końcu, według adresu. Najpierw wpisz datę, potem szukaj mieszkania w jego dniu. ' +
    'Gdy mieszkanie ma datę i godzinę, status zmienia się na „Zaplanowane” i mieszkańcy widzą termin na stronie parafii ' +
    '(„Sprawdź termin”).');
  sh.getRange(1, pc('Godzina wizyty')).setNote(HOUR_NOTE);
  sh.getRange(1, pc('Status')).setNote('„Zaplanowane” tylko z datą i godziną. Po wizycie: „Po wizycie”, „Nie zastano” albo „Odwołane”.');
  sh.getRange(1, pc(COL_UK)).setNote('Notatka dla kancelarii. Nie pokazuje się na stronie.');
  sh.setConditionalFormatRules(hourCf_(sh, P_HEAD, rows, false)
    .concat(statusCf_(sh.getRange(2, 1, rows, pc(COL_ID) - 1), P_HEAD)));
  sh.hideColumns(pc(COL_ID), W - pc(COL_ID) + 1);
  sh.getProtections(SpreadsheetApp.ProtectionType.SHEET).forEach(p => p.remove());
  ownerOnly_(sh.protect().setDescription('Dane zgłoszeń zmienia kancelaria. Ksiądz wpisuje datę, godzinę, czas wizyty, status i uwagi.')
    .setUnprotectedRanges([sh.getRange(2, from, rows, edit)]));
  return changed;
}

// Kolory komórki z godziną: czerwony, gdy ten sam ksiądz ma tego dnia drugie mieszkanie o tej
// godzinie; żółty, gdy godzina jest poza porą, o którą prosili mieszkańcy (tylko ostrzeżenie);
// szara czcionka, gdy godzinę wyliczył skrypt (równa kolumnie COL_AUTO w arkuszu księdza).
// Formuły bez przecinków i średników (tylko * + i funkcje z jednym argumentem): reguły czyta się
// w języku arkusza, a w polskim argumenty rozdziela ";".
// head: nagłówki kolumn; byPriest: arkusz z wieloma księżmi (porównujemy też kolumnę "Ksiądz").
function hourCf_(sh, head, rows, byPriest) {
  const L = h => { let n = head.indexOf(h) + 1, out = ''; while (n) { out = String.fromCharCode(65 + (n - 1) % 26) + out; n = Math.floor((n - 1) / 26); } return out; };
  const D = L('Data wizyty'), G = L('Godzina wizyty'), S = L('Status'), P = L('Pora odwiedzin');
  const K = byPriest ? L('Ksiądz') : '', A = L(COL_AUTO);
  if (!D || !G || !S) return [];
  const rng = sh.getRange(G + '2:' + G + (rows + 1));
  const cell = c => '$' + c + '2', col = c => '$' + c + '$2:$' + c;
  const live = '(' + cell(G) + '<>"")*(' + cell(D) + '<>"")*(' + cell(S) + '<>"Odwołane")' + (K ? '*(' + cell(K) + '<>"")' : '');
  const mine = A ? '*(' + cell(A) + '<>' + cell(G) + ')' : '';
  const dup = '=' + live + mine + '*(SUMPRODUCT((' + col(D) + '=' + cell(D) + ')*(' + col(G) + '=' + cell(G) + ')*(' +
    col(S) + '<>"Odwołane")' + (A ? '*(' + col(A) + '<>' + col(G) + ')' : '') + (K ? '*(' + col(K) + '=' + cell(K) + ')' : '') + ')>1)>0';
  const rule = () => SpreadsheetApp.newConditionalFormatRule().setRanges([rng]);
  const out = [rule().whenFormulaSatisfied(dup).setBackground('#f4c7c3').setFontColor('#a50e0e').build()];
  const auto = A ? '(' + cell(A) + '=' + cell(G) + ')' : '';
  if (P) {
    const t = 'TO_TEXT(' + cell(G) + ')';
    const off = PORA_HOURS.map(x => '(' + cell(P) + '="' + x[0] + '")*((' + t + '<"' + x[1] + '")+(' + t + '>"' + x[2] + '"))');
    const pora = live + '*(' + off.join('+') + ')';
    if (auto) out.push(rule().whenFormulaSatisfied('=' + pora + '*' + auto + '>0').setBackground('#fce8b2')
      .setFontColor('#80868b').setItalic(true).build());
    out.push(rule().whenFormulaSatisfied('=' + pora + '>0').setBackground('#fce8b2').build());
  }
  if (auto) out.push(rule().whenFormulaSatisfied('=' + auto + '*(' + cell(G) + '<>"")>0').setFontColor('#80868b').setItalic(true).build());
  return out;
}

// Zakładka zgłoszeń: kolory godziny (hourCf_) i całych wierszy według statusu, przed innymi
// regułami kancelarii; nasze poprzednie reguły (rozpoznawane po formule) zastępujemy.
function hourRules_(sh, head) {
  const ours = r => {
    const b = r.getBooleanCondition && r.getBooleanCondition();
    const f = b ? String(b.getCriteriaValues()[0] || '') : '';
    return f.indexOf('SUMPRODUCT(') !== -1 || f.indexOf('TO_TEXT(') !== -1 || STATUS_CF_RE.test(f);
  };
  const rows = sh.getMaxRows() - 1;
  const keep = sh.getConditionalFormatRules().filter(r => !ours(r));
  sh.setConditionalFormatRules(hourCf_(sh, head, rows, true)
    .concat(statusCf_(sh.getRange(2, 1, rows, head.length), head), keep));
}

// Kolor całego wiersza według statusu (jak w arkuszach księży).
const STATUS_CF_RE = /^=\$[A-Z]+2="(Po wizycie|Nie zastano|Odwołane)"$/;
function statusCf_(range, head) {
  let n = head.indexOf('Status') + 1, st = '';
  if (!n) return [];
  while (n) { st = String.fromCharCode(65 + (n - 1) % 26) + st; n = Math.floor((n - 1) / 26); }
  const rule = f => SpreadsheetApp.newConditionalFormatRule().whenFormulaSatisfied('=$' + st + '2="' + f + '"').setRanges([range]);
  return [
    rule('Po wizycie').setBackground('#e6f4ea').build(),
    rule('Nie zastano').setBackground('#fef7e0').build(),
    rule('Odwołane').setFontColor('#9aa0a6').setStrikethrough(true).build()
  ];
}

// Ochrona arkusza: zmieniać może tylko właściciel (i skrypt), poza zakresami wyłączonymi.
function ownerOnly_(p) {
  const me = Session.getEffectiveUser();
  p.addEditor(me);
  p.removeEditors(p.getEditors().filter(u => u.getEmail() !== me.getEmail()));
  if (p.canDomainEdit()) p.setDomainEdit(false);
  return p;
}

// ---------- Zakładka "Trasa" w arkuszu księdza ----------
// Lista dni księdza. Zaznaczenie "Utwórz trasę" (wyzwalacz onPriestEdit, działa jako właściciel)
// tworzy dokument z trasą na ten dzień, taki jak "Listy wizyt na dzień…", tylko z jego wizytami,
// i udostępnia go do podglądu tylko jemu.

function routeSheet_(pss) {
  const sh = pss.getSheetByName(R_SHEET) || pss.insertSheet(R_SHEET);
  const rows = sh.getMaxRows() - 1;
  sh.getRange(1, 1, 1, R_HEAD.length).setValues([R_HEAD]).setFontWeight('bold').setBackground('#e8eaed').setWrap(true);
  sh.getRange(1, 3).setBackground('#fff2cc').setNote('Zaznacz przy dniu: po kilku sekundach w kolumnie „Trasa” ' +
    'pojawi się link do dokumentu z kolejnością wizyt, mapą trasy i telefonami. Można zaznaczać ponownie (np. po zmianie godzin).');
  sh.setFrozenRows(1);
  [210, 90, 110, 170, 150].forEach((w, i) => sh.setColumnWidth(i + 1, w));
  sh.getRange(2, 1, rows, 1).setNumberFormat('dddd, dd.mm.yyyy');
  sh.getRange(2, 2, rows, 2).setNumberFormat('0');
  sh.getRange(2, 5, rows, 1).setNumberFormat('dd.mm.yyyy hh:mm');
  sh.getProtections(SpreadsheetApp.ProtectionType.SHEET).forEach(p => p.remove());
  ownerOnly_(sh.protect().setDescription('Listę dni uzupełnia skrypt. Ksiądz zaznacza tylko „Utwórz trasę”.')
    .setUnprotectedRanges([sh.getRange(2, 3, rows, 1)]));
  return sh;
}

// Dni księdza (bez odwołanych wizyt) z liczbą mieszkań. Zapis tylko po zmianie; linki zostają przy dniach.
function routeDays_(pss, list) {
  const sh = pss.getSheetByName(R_SHEET);
  if (!sh) return;
  const count = Object.create(null);
  list.forEach(r => { if (r.data && r.status !== 'Odwołane') count[r.data] = (count[r.data] || 0) + 1; });
  const days = Object.keys(count).sort();
  const have = Math.max(sh.getLastRow() - 1, 0);
  const cur = have ? sh.getRange(2, 1, have, R_HEAD.length).getValues() : [];
  const curDays = cur.map(r => dayOf_(r[0]));
  if (days.length === have && days.every((d, i) => d === curDays[i] && count[d] === cur[i][1])) return;
  const links = have ? sh.getRange(2, 4, have, 1).getRichTextValues() : [];
  const keep = Object.create(null);
  curDays.forEach(function (d, i) { if (d && cur[i][4]) keep[d] = [links[i][0], cur[i][4]]; });
  if (have) sh.getRange(2, 1, have, R_HEAD.length).clearContent().clearDataValidations();
  if (!days.length) return;
  sh.getRange(2, 1, days.length, 3).setValues(days.map(d => [dayDate_(d), count[d], false]));
  sh.getRange(2, 3, days.length, 1).setDataValidation(SpreadsheetApp.newDataValidation().requireCheckbox().build());
  days.forEach(function (d, i) {
    if (!keep[d]) return;
    sh.getRange(i + 2, 4).setRichTextValue(keep[d][0]);
    sh.getRange(i + 2, 5).setValue(keep[d][1]);
  });
}

function routeRequest_(e, sh) {
  const rg = e.range, r1 = Math.max(rg.getRow(), 2), n = rg.getLastRow() - r1 + 1;
  if (n < 1 || rg.getColumn() > 3 || rg.getLastColumn() < 3) return;
  const todo = [];
  sh.getRange(r1, 1, n, 3).getValues().forEach(function (v, i) {
    if (v[2] === true && dayOf_(v[0])) todo.push([r1 + i, dayOf_(v[0])]);
  });
  if (!todo.length) return;
  todo.forEach(t => sh.getRange(t[0], 4).setValue('Tworzę trasę…'));
  SpreadsheetApp.flush();
  const props = PropertiesService.getScriptProperties();
  const reg = JSON.parse(props.getProperty('priestFiles') || '{}');
  const who = reg[e.source.getId()];
  const lock = lock_();
  if (!lock.tryLock(60000)) {
    todo.forEach(t => { sh.getRange(t[0], 3).setValue(false); sh.getRange(t[0], 4).setValue('Spróbuj ponownie za minutę.'); });
    return;
  }
  try {
    todo.forEach(function (t) {
      try {
        if (!who) throw new Error('arkusz nie jest zarejestrowany w parafii');
        const url = priestRoute_(who, t[1]);
        sh.getRange(t[0], 4).setRichTextValue(SpreadsheetApp.newRichTextValue().setText('Otwórz trasę').setLinkUrl(url).build());
        sh.getRange(t[0], 5).setValue(new Date());
      } catch (err) {
        console.warn(err);
        sh.getRange(t[0], 4).setValue('Błąd: ' + ((err && err.message) || err));
      }
      sh.getRange(t[0], 3).setValue(false);
    });
    // Zmiany w arkuszu, które przyszły w tym czasie.
    for (let i = 0; i < 3 && props.getProperty('pending'); i++) {
      props.deleteProperty('pending');
      syncLocked_(false, true);
    }
  } finally {
    lock.releaseLock();
  }
}

// Dokument z trasą jednego księdza na dany dzień (w folderze z arkuszami księży, do podglądu
// tylko dla niego). Nazwa stała: ponowne utworzenie nadpisuje dokument.
function priestRoute_(who, day) {
  const s = settings_();
  const list = visits_().filter(v => v.day === day && v.ksiadz === who.name);
  if (!list.length) throw new Error('na ten dzień nie ma wizyt');
  const folder = folderAt_(s.pfolder, SET_PFOLDER, P_FOLDER_NAME, true);
  const doc = docIn_(folder, 'Trasa ' + day + ' (' + WEEKDAYS[dayDate_(day).getDay()] + ') – ' + who.name);
  const groups = Object.create(null);
  groups[who.name] = list;
  fillDoc_(doc, s, day, [who.name], groups);
  const url = doc.getUrl(), id = doc.getId();
  doc.saveAndClose();
  const f = DriveApp.getFileById(id);
  f.setShareableByEditors(false);
  if (who.email) f.addViewer(who.email);
  return url;
}

// Odbiera dostęp do dokumentów z trasami księdza (zmiana konta albo koniec jego arkusza).
function unshareRoutes_(folder, name, email) {
  if (!folder || !email) return;
  const files = folder.getFiles();
  while (files.hasNext()) {
    const f = files.next();
    const n = f.getName();
    if (n.indexOf('Trasa ') !== 0 || n.slice(-(name.length + 3)) !== ' – ' + name) continue;
    try { f.removeViewer(email); } catch (err) { console.warn(err); }
  }
}

// Udostępnia arkusz kontu księdza (poprzedniemu kontu odbiera dostęp). Zwraca e-mail albo ''.
function share_(fid, p, e, warnings, folder) {
  const f = DriveApp.getFileById(fid);
  f.setShareableByEditors(false);   // ksiądz nie może udostępnić arkusza dalej
  if (e.email && e.email !== p.email) {
    try { f.removeEditor(e.email); } catch (err) { console.warn(err); }
    unshareRoutes_(folder, p.name, e.email);
    e.email = '';
  }
  if (!p.email) {
    warnings.push(p.name + ': brak e-maila w „Ustawieniach”, arkusz nie jest nikomu udostępniony.');
  } else if (!EMAIL_RE.test(p.email)) {
    warnings.push(p.name + ': nieprawidłowy e-mail „' + p.email + '”.');
  } else {
    try {
      f.addEditor(p.email);
      e.email = p.email;
    } catch (err) {
      console.warn(err);
      warnings.push(p.name + ': nie udało się udostępnić arkusza ' + p.email + ' (to musi być konto Google).');
    }
  }
  if (f.getSharingAccess() !== DriveApp.Access.PRIVATE) {
    warnings.push(p.name + ': arkusz jest dostępny przez link dla innych osób. Zmień to w „Udostępnij”.');
  }
  return e.email;
}

// Folder bez nikogo poza właścicielem i bez dostępu przez link.
function private_(folder) {
  try {
    const owner = folder.getOwner() ? folder.getOwner().getEmail() : '';
    const others = folder.getEditors().concat(folder.getViewers()).filter(u => u.getEmail() !== owner);
    return folder.getSharingAccess() === DriveApp.Access.PRIVATE && !others.length;
  } catch (err) {
    console.warn(err);
    return true;
  }
}

function changedSince_(ids, t) {
  return ids.some(function (id) {
    try { return DriveApp.getFileById(id).getLastUpdated().getTime() >= t; } catch (err) { return true; }
  });
}

function readSnap_(ss) {
  const out = Object.create(null);
  const sh = ss.getSheetByName(SYNC_SHEET);
  if (!sh || sh.getLastRow() < 2) return out;
  sh.getRange(2, 1, sh.getLastRow() - 1, SYNC_HEAD.length).getDisplayValues().forEach(function (r) {
    const x = r.map(tx_);
    if (x[0]) out[x[0]] = { data: x[1], godz: x[2], status: x[3], uwagi: x[4], auto: x[5], autoGodz: x[6] || '', czas: x[7] || '' };
  });
  return out;
}

// Zapis tylko wtedy, gdy stan się zmienił.
function writeSnap_(ss, rows, old) {
  const same = rows.length === Object.keys(old).length && rows.every(function (r) {
    const o = old[r[0]];
    return o && o.data === r[1] && o.godz === r[2] && o.status === r[3] && o.uwagi === r[4] && o.auto === r[5] &&
      o.autoGodz === r[6] && o.czas === r[7];
  });
  if (same) return;
  let sh = ss.getSheetByName(SYNC_SHEET);
  if (!sh) {
    sh = ss.insertSheet(SYNC_SHEET, ss.getSheets().length);
    sh.getRange(1, 1, 1, SYNC_HEAD.length).setValues([SYNC_HEAD]).setFontWeight('bold');
    sh.protect().setWarningOnly(true).setDescription('Stan synchronizacji z arkuszami księży (skrypt). Nie zmieniaj.');
    sh.hideSheet();
  }
  const W = SYNC_HEAD.length, have = Math.max(sh.getLastRow() - 1, 0);
  sh.getRange(1, 1, 1, W).setValues([SYNC_HEAD]);
  if (sh.getMaxRows() < rows.length + 1) sh.insertRowsAfter(sh.getMaxRows(), rows.length + 1 - sh.getMaxRows());
  if (rows.length) sh.getRange(2, 1, rows.length, W).setNumberFormat('@').setValues(rows.map(r => r.map(lit_)));
  if (have > rows.length) sh.getRange(rows.length + 2, 1, have - rows.length, W).clearContent();
}

// Tekst do porównań: bez spacji na brzegach i bez apostrofu, który wymusza tekst w komórce.
function tx_(v) {
  return String(v == null ? '' : v).trim().replace(/^'/, '');
}
// Wartość do zapisu w komórce z tekstem: "=..." nie może stać się formułą.
function lit_(v) {
  return typeof v === 'string' && /^[=＝]/.test(v) ? "'" + v : v;
}
function shown_(v) {
  return v instanceof Date ? Utilities.formatDate(v, TZ, 'dd.MM.yyyy') : tx_(v);
}
function dayOf_(v) {
  const d = date_(v);
  return d ? day_(d) : '';
}

// ---------- Daty, numery, liczebniki ----------

function dayDate_(day) {
  const m = day.split('-');
  return new Date(+m[0], +m[1] - 1, +m[2], 12);
}
function dotted_(day) { return day.split('-').reverse().join('.'); }
function longDay_(day) {
  const d = dayDate_(day);
  return WEEKDAYS[d.getDay()] + ', ' + d.getDate() + ' ' + MONTHS[d.getMonth()] + ' ' + d.getFullYear();
}
function cap_(s) { return s.charAt(0).toUpperCase() + s.slice(1); }

// Godzina z komórki ("16:00", "16.30", "16:00–18:00") jako minuty od północy; brak = na koniec.
function minutes_(s) {
  const m = /(\d{1,2})[:.](\d{2})/.exec(String(s || ''));
  return m ? +m[1] * 60 + +m[2] : Infinity;
}
function cmpMin_(a, b) { return a === b ? 0 : a - b; }

// "5" < "12" < "12a"; puste (dom bez mieszkań) na początku.
function cmpNr_(a, b) {
  const x = parseInt(a, 10), y = parseInt(b, 10);
  return (isNaN(x) ? -1 : x) - (isNaN(y) ? -1 : y) || String(a).localeCompare(String(b), 'pl');
}
// Pora odwiedzin jako liczba: 0 "Przed południem", 1 "Obojętnie" (i bez pory), 2 "Po południu".
function poraRank_(p) {
  p = String(p || '');
  return /^przed/i.test(p) ? 0 : /^po\s*poł/i.test(p) ? 2 : 1;
}
function cmpPora_(a, b) { return poraRank_(a) - poraRank_(b); }
// Kolejność mieszkań według adresu: ulica, nr domu, pora odwiedzin, nr mieszkania.
function cmpVisit_(a, b) {
  return cmpBuilding_(a, b) || cmpPora_(a.pora, b.pora) || cmpNr_(a.lokal, b.lokal);
}
// Kolejność mieszkań jednego dnia (także dla godzin wyliczanych): najpierw pora odwiedzin
// (przed południem, obojętnie, po południu), w porze: ulica, nr domu, nr mieszkania.
function cmpDay_(a, b) {
  return cmpPora_(a.pora, b.pora) || cmpBuilding_(a, b) || cmpNr_(a.lokal, b.lokal);
}
// Arkusz księdza: mieszkania z datą dzień po dniu (w dniu jak cmpDay_), na końcu te bez daty,
// według adresu.
function cmpPlan_(a, b) {
  if (!a.data !== !b.data) return a.data ? -1 : 1;
  if (a.data !== b.data) return a.data < b.data ? -1 : 1;
  const id = String(a.id || ''), jd = String(b.id || '');
  return (a.data ? cmpDay_(a, b) : cmpVisit_(a, b)) || (id < jd ? -1 : id > jd ? 1 : 0);
}
function cmpBuilding_(a, b) {
  return STREETS.indexOf(a.ulica) - STREETS.indexOf(b.ulica) || a.ulica.localeCompare(b.ulica, 'pl') || cmpNr_(a.dom, b.dom);
}

// 1 mieszkanie, 2 mieszkania, 5 mieszkań, 22 mieszkania, 12 mieszkań
function plural_(n, one, few, many) {
  if (n === 1) return one;
  const d = n % 10, t = n % 100;
  return d >= 2 && d <= 4 && (t < 12 || t > 14) ? few : many;
}

function esc_(s) {
  return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
}

// ---------- Pomocnicze ----------

function phoneOk_(s) {
  return /^[0-9 +()\-]+$/.test(s) && s.replace(/\D/g, '').length >= 7;
}

// Numer domu / mieszkania: same cyfry zapisujemy jako liczbę (poprawne sortowanie),
// resztę jako tekst, bo np. "3/5" Arkusze zamieniłyby na datę.
function number_(s) {
  if (!s) return '';
  if (/^\d+$/.test(s)) return Number(s);
  const t = safeText_(s);
  return t === s ? "'" + s : t;
}

function clean_(v, max) {
  return String(v == null ? '' : v).trim().slice(0, max);
}

// Tekst zaczynający się od =, +, -, @ (także w wersji pełnej szerokości)
// Arkusze lub Excel mogłyby potraktować jako formułę. Dodajemy apostrof,
// który zostaje w treści, więc formuła nie zadziała także po eksporcie do CSV.
function safeText_(s) {
  if (typeof s !== 'string' || !s) return s;
  return /^[=+\-@\t\r＝＋－＠]/.test(s) ? "''" + s : s;
}

function json_(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}
