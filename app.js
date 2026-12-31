(function () {
  "use strict";

  // ===== KONFIGURACJA =====
  // Adres aplikacji internetowej Google Apps Script (kończy się na /exec).
  // Formularze Zespołu Charytatywnego („Chcę pomóc”, „Szukam pomocy”):
  var SCRIPT_URL = "https://script.google.com/macros/s/AKfycbxQnUtSA23rEhKbNgvlfnlBWYWvwjS6bMwVsO6O4FVpeqNTVxMkUMAGH14kWY5hqvay/exec";
  // Wizyta duszpasterska (kolęda): osobny arkusz i osobny skrypt (apps-script/Koleda.gs).
  var KOLEDA_URL = "https://script.google.com/macros/s/AKfycbxbXBmHd4u0hBwesS0JlLwnqRpZdhCYyJYuSQ042EM_8SXRYGP7ezel9hBkd3wf5-Dldw/exec";

  // Kategorie pomocy (wspólne dla obu formularzy).
  var CATEGORIES = [
    "Zakupy i sprawunki",
    "Transport (np. do lekarza)",
    "Drobne naprawy w domu",
    "Sprzątanie i pomoc w domu",
    "Odwiedziny i rozmowa",
    "Żywność, odzież, rzeczy",
    "Pomoc w urzędzie i formalnościach",
    "Nauka i korepetycje",
    "Inne"
  ];

  var params = new URLSearchParams(location.search);
  var theme = params.get("theme");
  document.documentElement.setAttribute("data-theme",
    theme === "dark" || theme === "auto" ? theme : "light");

  // Automatyczna wysokość: strona podaje swoją wysokość stronie-rodzicowi (iframe).
  function postHeight() {
    if (window.parent === window) return;
    var h = Math.ceil(document.body.getBoundingClientRect().height);
    window.parent.postMessage({ type: "iframe-height", height: h }, "*");
  }
  if ("ResizeObserver" in window) new ResizeObserver(postHeight).observe(document.body);
  window.addEventListener("load", postHeight);
  // Strona-rodzic może poprosić o wysokość (np. z atrybutu onload ramki, który
  // zaczyna nasłuchiwać dopiero po załadowaniu formularza).
  window.addEventListener("message", function (e) {
    if (e.source === window.parent && e.data && e.data.type === "iframe-height-request") postHeight();
  });

  // Kategorie jako pola wyboru
  document.querySelectorAll("[data-categories]").forEach(function (box) {
    CATEGORIES.forEach(function (c) {
      var label = document.createElement("label");
      label.className = "check";
      var input = document.createElement("input");
      input.type = "checkbox";
      input.name = "kategorie";
      input.value = c;
      var span = document.createElement("span");
      span.textContent = c;
      label.append(input, span);
      box.appendChild(label);
    });
  });

  // Lista ulic w „Sprawdź termin” = ta sama co w formularzu zgłoszenia.
  document.querySelectorAll("select[data-streets-from]").forEach(function (s) {
    var src = document.getElementById(s.getAttribute("data-streets-from"));
    if (src) s.innerHTML = src.innerHTML;
  });

  var tabs = initTabs();
  document.querySelectorAll("form[data-form]").forEach(function (f) { initForm(f); });

  function active(el) { return !el.closest("[hidden]"); }

  // ===== Lista próśb w formularzu „Chcę pomóc” =====
  // Serwer zwraca tylko prośby zaznaczone przez koordynatora do publikacji
  // i tylko dane anonimowe: rodzaj pomocy, opis publiczny, datę dodania.
  function initRequests(form) {
    var box = form.querySelector("[data-requests]");
    if (!box) return null;
    if (!SCRIPT_URL) { box.hidden = true; return null; }
    var list = box.querySelector(".requests");
    var loading = box.querySelector("[data-loading]");
    var empty = box.querySelector("[data-empty]");
    var more = box.querySelector("[data-more]");
    var unpick = box.querySelector("[data-unpick]");
    var intro = box.querySelector("[data-requests-note]");
    var note = form.querySelector("[data-picked]");
    var SHOW = 3;
    var items = [];
    var expanded = false;
    var loaded = false;
    var dateFmt = new Intl.DateTimeFormat("pl-PL", { day: "numeric", month: "long" });

    function fmtDate(s) {
      var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s || "");
      return m ? dateFmt.format(new Date(+m[1], +m[2] - 1, +m[3])) : "";
    }

    function card(it) {
      var label = document.createElement("label");
      label.className = "request";
      var input = document.createElement("input");
      input.type = "radio";
      input.name = "zgloszenie";
      input.value = it.id;
      var body = document.createElement("span");
      body.className = "request-body";
      var cats = document.createElement("span");
      cats.className = "request-cats";
      cats.textContent = (it.kategorie || []).join(" · ");
      var text = document.createElement("span");
      text.className = "request-text";
      // Spójniki i przyimki jednoliterowe nie zostają na końcu wiersza.
      text.textContent = (it.opis || "Szczegóły przekaże koordynator.")
        .replace(/(^|\s)([aiouwzAIOUWZ])\s+/g, "$1$2\u00a0")
        .replace(/(\u00a0)([aiouwzAIOUWZ])\s+/g, "$1$2\u00a0");
      if (!it.opis) text.classList.add("is-muted");
      body.append(cats, text);
      var d = fmtDate(it.data);
      if (d) {
        var date = document.createElement("span");
        date.className = "request-date";
        date.textContent = "Dodano " + d;
        body.append(date);
      }
      var pick = document.createElement("span");
      pick.className = "request-pick";
      pick.setAttribute("aria-hidden", "true");
      label.append(input, body, pick);
      return label;
    }

    function render() {
      var sel = selected();
      list.textContent = "";
      loading.hidden = true;
      empty.hidden = items.length > 0;
      var shown = expanded ? items : items.slice(0, SHOW);
      shown.forEach(function (it) { list.appendChild(card(it)); });
      if (sel) {
        var input = list.querySelector('input[value="' + CSS.escape(sel) + '"]');
        if (input) input.checked = true;
      }
      more.textContent = "Pokaż wszystkie (" + items.length + ")";
      update();
    }

    function selected() {
      var c = list.querySelector("input:checked");
      return c ? c.value : "";
    }

    function uncheck() {
      var c = list.querySelector("input:checked");
      if (c) c.checked = false;
    }

    // Po wyborze prośby zostaje na liście tylko ona, a pytanie „W czym możesz pomóc?”
    // znika, bo rodzaj pomocy wynika z prośby. „Anuluj wybór” przywraca wszystko.
    function update() {
      var has = !!selected();
      list.querySelectorAll(".request").forEach(function (l) {
        l.hidden = has && !l.querySelector("input").checked;
      });
      more.hidden = has || expanded || items.length <= SHOW;
      unpick.hidden = !has;
      // Pusta lista: bez podpowiedzi „Wybierz prośbę…”, zostaje tylko żółta informacja.
      intro.hidden = has || (loaded && !items.length);
      note.hidden = !has;
      form.querySelectorAll("[data-general]").forEach(function (el) { el.hidden = has; });
      postHeight();
    }

    list.addEventListener("change", update);
    more.addEventListener("click", function () { expanded = true; render(); });
    unpick.addEventListener("click", function () { uncheck(); update(); });

    function load() {
      return fetch(SCRIPT_URL + "?action=prosby", { cache: "no-store" })
        .then(function (r) { return r.json(); })
        .then(function (res) {
          if (!res || !res.ok || !Array.isArray(res.items)) throw new Error("bad");
          items = res.items;
          loaded = true;
          render();
        })
        .catch(function () {
          // Bez listy formularz działa jak dotąd (ogólna oferta pomocy).
          box.hidden = true;
          uncheck();
          update();
        });
    }
    load();

    return {
      selected: selected,
      // Rodzaj pomocy wybranej prośby (pole „W czym możesz pomóc?” jest wtedy ukryte).
      categories: function () {
        var id = selected();
        var it = items.find(function (x) { return x.id === id; });
        return it ? (it.kategorie || []) : [];
      },
      // Ktoś inny zdążył zgłosić się do tej prośby: odświeżamy listę bez niej.
      taken: function () {
        uncheck();
        update();
        return load().then(function () {
          box.scrollIntoView({ behavior: "smooth", block: "start" });
        });
      },
      reset: function () {
        expanded = false;
        list.textContent = "";
        update();
        load();
      }
    };
  }

  // ===== Zakładki na jednej stronie (kolęda: „Zgłoś wizytę” / „Sprawdź termin”) =====
  function initTabs() {
    var buttons = document.querySelectorAll("[data-tab]");
    if (!buttons.length) return null;
    function show(name) {
      buttons.forEach(function (b) {
        b.setAttribute("aria-selected", b.getAttribute("data-tab") === name ? "true" : "false");
      });
      document.querySelectorAll("[data-panel]").forEach(function (p) {
        p.hidden = p.getAttribute("data-panel") !== name;
      });
      postHeight();
    }
    buttons.forEach(function (b) {
      b.addEventListener("click", function () { show(b.getAttribute("data-tab")); });
    });
    show(location.hash === "#sprawdz" ? "sprawdz" : buttons[0].getAttribute("data-tab"));
    return { show: show, bar: buttons[0].closest('[role="tablist"]') };
  }

  // ===== „Sprawdź termin”: wynik wyszukiwania zgłoszenia =====
  var KANCELARIA = "Kancelaria parafialna: tel. (12) 266 62 82.";
  var WEEKDAY_IN = ["w niedzielę", "w poniedziałek", "we wtorek", "w środę", "w czwartek", "w piątek", "w sobotę"];
  var dayFmt = new Intl.DateTimeFormat("pl-PL", { day: "numeric", month: "long", year: "numeric" });
  var monFmt = new Intl.DateTimeFormat("pl-PL", { month: "short" });
  var wdFmt = new Intl.DateTimeFormat("pl-PL", { weekday: "short" });

  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }
  function nb(s) { return s.replace(/ /g, " "); }

  // Kartka z kalendarza.
  function calTile(d) {
    var cal = el("div", "cal");
    cal.setAttribute("aria-hidden", "true");
    cal.append(el("span", "cal-mon", monFmt.format(d).replace(".", "")),
      el("span", "cal-day", String(d.getDate())),
      el("span", "cal-wd", wdFmt.format(d)));
    return cal;
  }

  // Zaplanowana wizyta jako ogłoszenie, np.:
  // „Ks. Jan Kowalski odwiedzi Państwa we wtorek, 5 stycznia 2027 r., około godz. 16:00.”
  function plannedVisit(box, res) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(res.data || "");
    if (!m) return false;
    var d = new Date(+m[1], +m[2] - 1, +m[3]);
    var g = String(res.godzina || "").trim();
    var who = String(res.ksiadz || "").trim();

    var text = el("p", "visit-text");
    function add(t, bold) { text.append(bold ? el("strong", null, t) : document.createTextNode(t)); }
    if (who) { add(who.charAt(0).toUpperCase() + who.slice(1), true); add(" odwiedzi Państwa"); }
    else add("Kapłan odwiedzi Państwa");
    text.append(document.createElement("br"));   // dzień i godzina w nowym wierszu
    add(nb(WEEKDAY_IN[d.getDay()]) + ", " + nb(dayFmt.format(d)) + " r.", true);
    var range = /^(\d{1,2}[:.]\d{2})\s*[–—-]\s*(\d{1,2}[:.]\d{2})$/.exec(g);
    if (range) { add(", między "); add("godz. " + range[1], true); add(" a "); add(range[2], true); add("."); }
    else if (/^\d{1,2}[:.]\d{2}$/.test(g)) { add(", około "); add("godz. " + g, true); add("."); }
    else if (g) { add(", "); add("godz. " + g, true); add("."); }

    var body = el("div", "visit");
    body.append(el("span", "visit-lead", "Termin wizyty duszpasterskiej"), text,
      el("span", "visit-note", g
        ? "Godzina jest orientacyjna: kapłan może przyjść do 30 minut wcześniej lub później."
        : "Dokładną godzinę wizyty poda kancelaria parafialna."));
    box.classList.add("is-planned");
    box.append(calTile(d), body);
    return true;
  }

  // Czy adres jest zgłoszony (gdy nie ma jeszcze własnego terminu). Starsza wersja skryptu
  // nie podaje tej informacji: wtedy null.
  function registration(box, res) {
    if (typeof res.zgloszenie !== "boolean") return null;
    if (res.zgloszenie) {
      return { title: "Zgłoszenie pod tym adresem jest zarejestrowane",
        text: "Dokładny termin wizyty pojawi się tutaj, gdy ustali go ksiądz odpowiedzialny za Państwa rejon." };
    }
    var flat = box.closest("form").querySelector('[name="nr_mieszkania"]').value.trim();
    return { title: flat ? "Pod tym adresem nie ma zgłoszenia"
        : "Nie znaleźliśmy indywidualnego zgłoszenia: brak numeru mieszkania",
      text: (flat ? "Prosimy sprawdzić, czy adres jest wpisany tak samo jak w zgłoszeniu. " : "") +
        "W\u00a0razie problemów prosimy o\u00a0kontakt z\u00a0kancelarią albo z\u00a0księdzem odpowiedzialnym za rejon kolędowy. " + KANCELARIA };
  }

  // Mieszkanie bez własnego terminu: ogólne dni odwiedzin budynku (z zakładki „Podział kolędy”),
  // w takiej samej kartce jak ustalony termin. Dwie pory tego samego dnia są w jednym wierszu.
  function generalDates(box, res) {
    var today = new Date(), days = [];
    today.setHours(0, 0, 0, 0);
    (res.terminy || []).forEach(function (t) {
      var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(t.data || "");
      if (!m) return;
      var hours = t.od + "\u2060–\u2060" + t.do;   // bez łamania wiersza w środku godzin
      var same = days.filter(function (x) { return x.data === t.data; })[0];
      if (same) same.hours.push(hours);
      else days.push({ data: t.data, d: new Date(+m[1], +m[2] - 1, +m[3]), hours: [hours] });
    });
    if (!days.length) return false;
    var future = days.some(function (x) { return x.d >= today; });
    var who = String(res.ksiadz || "").trim();
    var cals = el("div", "cals");
    var text = el("p", "visit-text");
    text.append(el("strong", null, who ? who.charAt(0).toUpperCase() + who.slice(1) : "Kapłan"), " odwiedza ten budynek");
    days.forEach(function (x, i) {
      cals.append(calTile(x.d));
      text.append(el("br"), el("strong", null, nb(WEEKDAY_IN[x.d.getDay()]) + ", " + nb(dayFmt.format(x.d) + " r.")), ", ");
      x.hours.forEach(function (h, k) {
        text.append(k ? " i " : "", el("strong", null, nb(k ? h : "godz. " + h)));
      });
      text.append(i < days.length - 1 ? ";" : ".");
    });

    var reg = registration(box, res);
    var body = el("div", "visit");
    body.append(el("span", "visit-lead", "Ogólny terminarz odwiedzin"), text);
    if (!future) body.append(el("span", "visit-note", "Te dni już minęły. W sprawie wizyty prosimy o kontakt. " + KANCELARIA));
    else if (!reg) body.append(el("span", "visit-note", "To terminarz całego budynku."));
    if (reg) {
      var note = el("span", "visit-note");
      note.append(el("strong", null, reg.title + "."));
      if (future) note.append(" " + reg.text);
      body.append(note);
    }
    box.classList.add("is-planned");
    box.append(cals, body);
    return true;
  }

  function showResult(box, res) {
    var w = res && res.wynik;
    box.textContent = "";
    box.className = "lookup-result";
    if (!(w === "zaplanowane" && plannedVisit(box, res)) && !(w === "ogolny" && generalDates(box, res))) {
      var title, text;
      if (w === "po") {
        title = "Wizyta już się odbyła";
        text = "Dziękujemy za przyjęcie kapłana.";
      } else {
        var reg = registration(box, res || {});
        if (!(reg && res.zgloszenie)) box.classList.add("is-missing");
        title = reg ? reg.title : "Termin nie jest jeszcze ustalony";
        text = reg ? reg.text : "Jeśli zgłoszenie zostało wysłane, termin pojawi się tutaj, gdy ustali go ksiądz. " +
          "Sprawdź też, czy adres jest wpisany tak samo jak w zgłoszeniu. " + KANCELARIA;
      }
      box.append(el("strong", null, title), el("span", null, text));
    }
    box.hidden = false;
    postHeight();
  }

  // ===== Formularz „Wizyta duszpasterska”: rok i termin z arkusza (zakładka „Ustawienia”) =====
  // Po zmianie roku w arkuszu strona sama pokazuje nowy rok. Po terminie zgłoszeń znikają
  // zakładki i formularz: zostaje tylko „Sprawdź termin” z informacją, że zapisy są zakończone.
  // Strona jest pokazywana dopiero po odpowiedzi serwera (najwyżej po 8 s), żeby formularz
  // nie mignął. Gdy ustawień nie da się pobrać, formularz działa normalnie (serwer i tak
  // sprawdza termin).
  function initSeason(form, url) {
    var note = document.querySelector("[data-closed]");
    var ready = document.querySelector("[data-ready]");
    var wait = document.querySelector("[data-wait]");
    function reveal() {
      if (ready) ready.hidden = false;
      if (wait) wait.hidden = true;
      postHeight();
    }
    if (!note || !url) { reveal(); return null; }
    var timer = setTimeout(reveal, 8000);
    var dateFmt = new Intl.DateTimeFormat("pl-PL", { day: "numeric", month: "long", year: "numeric" });
    function close() {
      form.hidden = true;
      note.hidden = false;
      if (tabs) {
        if (tabs.bar) tabs.bar.hidden = true;
        tabs.show("sprawdz");
      }
      postHeight();
    }
    fetch(url + "?action=ustawienia", { cache: "no-store" })
      .then(function (r) { return r.json(); })
      .then(function (s) {
        if (!s || !s.ok) return;
        document.querySelectorAll("[data-rok]").forEach(function (el) { el.textContent = s.rok || ""; });
        var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s.termin || "");
        var box = document.querySelector("[data-termin-box]");
        if (m && box && s.otwarte) {
          box.querySelector("[data-termin]").textContent =
            (dateFmt.format(new Date(+m[1], +m[2] - 1, +m[3])) + " r.").replace(/ /g, "\u00a0");
          box.hidden = false;
        }
        if (!s.otwarte) close();
      })
      .catch(function () {})
      .then(function () {
        clearTimeout(timer);
        reveal();
      });
    return { close: close };
  }

  function initForm(form) {
    var started = Date.now();
    var kind = form.getAttribute("data-form");
    var lookup = kind === "sprawdz";   // „Sprawdź termin”: wynik pod formularzem zamiast podziękowania
    var url = kind === "koleda" || lookup ? KOLEDA_URL : SCRIPT_URL;
    var submitBtn = form.querySelector('button[type="submit"]');
    var submitLabel = submitBtn.textContent;
    var msg = form.querySelector(".form-msg");
    var done = lookup ? null : document.querySelector(".done");
    var requests = initRequests(form);
    var season = kind === "koleda" ? initSeason(form, url) : null;

    // Pokazywanie pól zależnie od wybranego typu zgłoszenia
    function applyTyp() {
      var checked = form.querySelector('input[name="typ"]:checked');
      var key = checked ? checked.getAttribute("data-key") : "";
      form.querySelectorAll("[data-only]").forEach(function (el) {
        el.hidden = el.getAttribute("data-only").split(" ").indexOf(key) === -1;
      });
      form.querySelectorAll("[data-after-typ]").forEach(function (el) { el.hidden = !key; });
      postHeight();
    }
    form.querySelectorAll('input[name="typ"]').forEach(function (r) {
      r.addEventListener("change", function () {
        applyTyp();
        clearErr(r.closest(".field"));
      });
    });
    applyTyp();

    function setErr(field, text) {
      var e = field.querySelector(".err");
      if (e) e.textContent = text || "";
      field.classList.toggle("has-err", !!text);
    }
    function clearErr(field) { if (field) setErr(field, ""); }

    var EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    function phoneOk(v) {
      return /^[0-9 +()\-]+$/.test(v) && v.replace(/\D/g, "").length >= 7;
    }

    function check(field) {
      var rule = field.getAttribute("data-req");
      var custom = field.getAttribute("data-msg");
      var inputs = field.querySelectorAll("input, textarea, select");
      if (rule === "text") {
        return inputs[0].value.trim() ? "" : (custom || "To pole jest wymagane.");
      }
      if (rule === "radio") {
        return field.querySelector("input:checked") ? "" : (custom || "Wybierz jedną z opcji.");
      }
      if (rule === "any") {
        return field.querySelector("input:checked") ? "" : (custom || "Wybierz co najmniej jedną opcję.");
      }
      if (rule === "consent") {
        return inputs[0].checked ? "" : (custom || "Ta zgoda jest wymagana, abyśmy mogli przyjąć zgłoszenie.");
      }
      // Numer domu; na ulicy oznaczonej data-odd (Słomiana) tylko numery nieparzyste.
      if (rule === "house") {
        var nr = inputs[0].value.trim();
        if (!nr) return custom || "Podaj numer domu.";
        var street = form.querySelector('select[name="ulica"] option:checked');
        if (street && street.hasAttribute("data-odd") && parseInt(nr, 10) % 2 !== 1) {
          return "Tylko numery nieparzyste.";
        }
        return "";
      }
      if (rule === "email-opt") {
        var m = inputs[0].value.trim();
        return !m || EMAIL_RE.test(m) ? "" : "Sprawdź adres e-mail.";
      }
      if (rule === "tel" || rule === "tel-opt") {
        var v = inputs[0].value.trim();
        if (!v) return rule === "tel" ? (custom || "Podaj numer telefonu.") : "";
        return phoneOk(v) ? "" : "Sprawdź numer telefonu.";
      }
      if (rule === "contact" || rule === "contact-opt") {
        var tel = field.querySelector('input[type="tel"]').value.trim();
        var mail = field.querySelector('input[type="email"]').value.trim();
        if (rule === "contact" && !tel && !mail) return custom || "Podaj telefon lub e-mail, abyśmy mogli się skontaktować.";
        if (tel && !phoneOk(tel)) return "Sprawdź numer telefonu.";
        if (mail && !EMAIL_RE.test(mail)) return "Sprawdź adres e-mail.";
      }
      return "";
    }

    function validate() {
      var first = null;
      form.querySelectorAll("[data-req]").forEach(function (field) {
        if (!active(field)) { clearErr(field); return; }
        var text = check(field);
        setErr(field, text);
        if (text && !first) first = field;
      });
      if (first) {
        var focusable = first.querySelector("input, textarea, select");
        if (focusable) focusable.focus({ preventScroll: true });
        first.scrollIntoView({ behavior: "smooth", block: "center" });
        postHeight();
      }
      return !first;
    }

    // Usuwanie błędu po poprawieniu pola
    form.addEventListener("input", function (e) {
      var field = e.target.closest("[data-req]");
      if (field && field.classList.contains("has-err") && !check(field)) clearErr(field);
    });
    // Zmiana wyboru może naprawić też inne pole (np. inna ulica -> numer domu już pasuje).
    form.addEventListener("change", function () {
      form.querySelectorAll("[data-req].has-err").forEach(function (field) {
        if (!check(field)) clearErr(field);
      });
    });

    function collect() {
      var data = new URLSearchParams();
      data.set("form", kind);
      data.set("elapsed", String(Date.now() - started));
      data.set("website", form.querySelector('[name="website"]').value);
      var cats = [];
      form.querySelectorAll("input[name], textarea[name], select[name]").forEach(function (el) {
        if (el.name === "website" || !active(el)) return;
        if (el.type === "checkbox") {
          if (el.name === "kategorie") { if (el.checked) cats.push(el.value); }
          else data.set(el.name, el.checked ? "Tak" : "Nie");
        } else if (el.type === "radio") {
          if (el.checked) data.set(el.name, el.value);
        } else {
          data.set(el.name, el.value.trim());
        }
      });
      if (!cats.length && requests) cats = requests.categories();
      data.set("kategorie", cats.join(", "));
      return data;
    }

    function errorText(code) {
      switch (code) {
        case "too_fast": return "Formularz został wysłany zbyt szybko. Odczekaj chwilę i spróbuj ponownie.";
        case "rate_limited": return "Otrzymaliśmy teraz bardzo dużo zgłoszeń. Spróbuj ponownie za godzinę.";
        case "invalid": return "Uzupełnij wymagane pola i spróbuj ponownie.";
        case "closed": return "Zapisy zostały już zakończone.";
        case "taken": return "Ktoś przed chwilą zgłosił się do tej prośby. Lista została odświeżona: wybierz inną prośbę albo wyślij ogólną ofertę pomocy.";
        default: return "Coś poszło nie tak. Spróbuj ponownie za chwilę.";
      }
    }

    form.addEventListener("submit", function (e) {
      e.preventDefault();
      msg.textContent = "";
      if (!validate()) return;
      if (!url) {
        msg.textContent = "Formularz nie jest jeszcze podłączony. Spróbuj ponownie później.";
        return;
      }
      submitBtn.disabled = true;
      submitBtn.textContent = lookup ? "Sprawdzanie…" : "Wysyłanie…";
      var picked = requests ? requests.selected() : "";
      fetch(url, { method: "POST", body: collect() })
        .then(function (r) { return r.json(); })
        .then(function (res) {
          if (res && res.ok && lookup) {
            showResult(form.querySelector("[data-result]"), res);
          } else if (res && res.ok) {
            var dg = done.querySelector("[data-done-general]");
            var dr = done.querySelector("[data-done-request]");
            if (dg && dr) { dg.hidden = !!picked; dr.hidden = !picked; }
            form.hidden = true;
            done.hidden = false;
            done.focus();
            window.scrollTo(0, 0);
            postHeight();
          } else {
            msg.textContent = errorText(res && res.error);
            if (res && res.error === "taken" && requests) requests.taken();
            if (res && res.error === "closed" && season) season.close();
          }
        })
        .catch(function () {
          msg.textContent = "Nie udało się wysłać formularza. Sprawdź połączenie z internetem i spróbuj ponownie.";
        })
        .then(function () {
          submitBtn.disabled = false;
          submitBtn.textContent = submitLabel;
        });
    });

    var again = done && done.querySelector("[data-again]");
    if (again) again.addEventListener("click", function () {
      form.reset();
      form.querySelectorAll("[data-req]").forEach(clearErr);
      msg.textContent = "";
      started = Date.now();
      applyTyp();
      done.hidden = true;
      form.hidden = false;
      if (requests) requests.reset();
      postHeight();
    });
  }
})();
