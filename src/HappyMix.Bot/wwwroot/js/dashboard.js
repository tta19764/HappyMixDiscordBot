// HappyMix dashboard: progressive enhancement only. Every form works without this file.
(() => {
    const minutes = value => Number(value.slice(0, 2)) * 60 + Number(value.slice(3, 5));
    const duration = span => span % 60 ? `${Math.floor(span / 60)}h ${span % 60}m` : `${span / 60}h`;

    // Time range preview: "Today 17:00 → Tomorrow 00:30", overnight and all-day badges, duration, same-time error.
    for (const form of document.querySelectorAll("[data-range]")) {
        const select = name => form.querySelector(`[data-time-part="${name}"]`);
        const fields = ["start-hour", "start-minute", "end-hour", "end-minute"].map(select);
        const [startHour, startMinute, endHour, endMinute] = fields;
        const allDay = form.querySelector("[data-all-day]");
        const preview = form.querySelector("[data-range-preview]");
        const save = form.querySelector("[data-range-save]");
        const part = name => preview.querySelector(`[data-${name}]`);
        const time = (hour, minute) => hour.value ? `${hour.value}:${minute.value || "00"}` : "";
        const setTime = (hour, minute, value) => {
            hour.value = value.slice(0, 2);
            if (![...minute.options].some(option => option.value === value.slice(3, 5)))
                minute.add(new Option(value.slice(3, 5), value.slice(3, 5)));
            minute.value = value.slice(3, 5);
        };
        const render = () => {
            const whole = Boolean(allDay?.checked);
            for (const field of fields) field.disabled = whole;
            const start = whole ? "00:00" : time(startHour, startMinute);
            const end = whole ? "00:00" : time(endHour, endMinute);
            const ready = Boolean(start && end);
            const span = whole ? 1440 : ready ? (minutes(end) - minutes(start) + 1440) % 1440 : 0;
            const overnight = whole || (ready && span > 0 && end < start);
            part("hint").hidden = ready;
            part("ok").hidden = !ready || span === 0;
            part("invalid").hidden = !ready || span > 0;
            preview.classList.toggle("hm-preview--invalid", ready && span === 0);
            part("from").textContent = start;
            part("until").textContent = end;
            part("until-day").textContent = overnight ? form.dataset.nextDay : "";
            part("overnight").hidden = whole || !overnight;
            part("all-day-badge").hidden = !whole;
            part("duration").textContent = span ? duration(span) : "";
            if (save) save.disabled = ready && span === 0;
        };
        form.addEventListener("input", render);
        form.addEventListener("change", render);
        render();

        // Quick-fill presets only fill the selects; saving stays explicit.
        const presets = form.querySelector("[data-presets]");
        if (!presets) continue;
        presets.hidden = false;
        const unpress = () => { for (const chip of presets.querySelectorAll("[aria-pressed]")) chip.setAttribute("aria-pressed", "false"); };
        presets.addEventListener("click", event => {
            const preset = event.target.closest("[data-start]");
            if (!preset) return;
            if (allDay) allDay.checked = false;
            setTime(startHour, startMinute, preset.dataset.start);
            setTime(endHour, endMinute, preset.dataset.end);
            unpress();
            preset.setAttribute("aria-pressed", "true");
            render();
        });
        form.addEventListener("change", event => { if (fields.includes(event.target) || event.target === allDay) unpress(); });
    }

    // Day tabs: arrow keys, Home and End move between tabs; the URL keeps the chosen date.
    for (const tabs of document.querySelectorAll("[data-day-tabs]")) {
        const links = [...tabs.querySelectorAll("a")];
        tabs.addEventListener("keydown", event => {
            const index = links.indexOf(document.activeElement);
            if (index < 0) return;
            const next = { ArrowRight: index + 1, ArrowLeft: index - 1, Home: 0, End: links.length - 1 }[event.key];
            if (next === undefined) return;
            event.preventDefault();
            links[(next + links.length) % links.length].focus();
        });
        // Keep the selected tab in view inside the horizontal strip without scrolling the page.
        const current = tabs.querySelector("[aria-current]");
        if (current) tabs.scrollLeft = current.offsetLeft - (tabs.clientWidth - current.offsetWidth) / 2;
    }

    // Settings: keep the Inherited / Custom / Off badge in sync with the control.
    const sources = { default: [0, "inherit"], custom: [1, "custom"], none: [2, ""] };
    for (const field of document.querySelectorAll("[data-source]")) {
        const badge = field.querySelector("[data-source-badge]");
        field.addEventListener("change", () => {
            const select = field.querySelector("select[data-source-control]");
            const mode = select ? (select.value === "" ? "default" : "custom")
                : field.querySelector("input[type=radio]:checked")?.value ?? "default";
            const [index, tone] = sources[mode];
            badge.textContent = (badge.dataset.labels || "Inherited|Custom|Off").split("|")[index];
            badge.className = "hm-badge" + (tone ? ` hm-badge--${tone}` : "");
            if (select) field.classList.toggle("hm-field--inherited", mode === "default");
        });
    }

    // Save bar: flag unsaved changes after the first edit.
    for (const form of document.querySelectorAll("[data-track-changes]"))
        form.addEventListener("input", () => { form.dataset.dirty = "true"; }, { once: true });

    // Move focus to a status or error banner rendered after a redirect so screen readers announce it.
    document.querySelector("[data-focus-on-load]")?.focus();
})();

// Confirmation panels: reveal the Cancel button and let Escape close an open panel.
for (const details of document.querySelectorAll("details.hm-confirm, details.hm-copyto")) {
    const cancel = details.querySelector("[data-close-details]");
    if (cancel) {
        cancel.hidden = false;
        cancel.addEventListener("click", () => { details.open = false; details.querySelector("summary").focus(); });
    }
    details.addEventListener("keydown", event => {
        if (event.key === "Escape" && details.open) {
            details.open = false;
            details.querySelector("summary").focus();
        }
    });
}

// Linked accounts: copy the one-time link.
for (const button of document.querySelectorAll("[data-copy]")) {
    const field = document.getElementById(button.dataset.copy);
    if (!field || !navigator.clipboard) continue;
    button.hidden = false;
    button.addEventListener("click", async () => {
        await navigator.clipboard.writeText(field.value);
        button.textContent = button.dataset.copied || "✓";
    });
}
// Header menus (theme, language): one open at a time, closed by Escape or a click outside.
const menus = [...document.querySelectorAll("[data-menu]")];
for (const menu of menus)
    menu.addEventListener("toggle", () => { if (menu.open) for (const other of menus) if (other !== menu) other.open = false; });
document.addEventListener("click", event => { for (const menu of menus) if (menu.open && !menu.contains(event.target)) menu.open = false; });
document.addEventListener("keydown", event => {
    if (event.key !== "Escape") return;
    const open = menus.find(menu => menu.open);
    if (open) { open.open = false; open.querySelector("summary").focus(); }
});

// Theme: switch in place and remember it in the same cookie the server reads; "system" follows the OS setting.
document.querySelector("[data-theme-form]")?.addEventListener("submit", event => {
    const theme = event.submitter?.value;
    if (!theme) return;
    event.preventDefault();
    const root = document.documentElement;
    const secure = location.protocol === "https:" ? "; Secure" : "";
    if (theme === "system") {
        root.removeAttribute("data-theme");
        document.cookie = `hm_theme=; Path=/; Max-Age=0; SameSite=Lax${secure}`;
    } else {
        root.dataset.theme = theme;
        document.cookie = `hm_theme=${theme}; Path=/; Max-Age=31536000; SameSite=Lax${secure}`;
    }
    document.querySelector('meta[name="color-scheme"]')?.setAttribute("content", theme === "system" ? "dark light" : theme);
    for (const meta of document.querySelectorAll("meta[data-theme-color]"))
        meta.media = theme === "system" ? `(prefers-color-scheme: ${meta.dataset.themeColor})` : meta.dataset.themeColor === theme ? "all" : "not all";
    const form = event.currentTarget;
    for (const button of form.querySelectorAll("[name=theme]")) button.setAttribute("aria-pressed", String(button.value === theme));
    for (const icon of document.querySelectorAll("[data-theme-icon]")) icon.hidden = icon.dataset.themeIcon !== theme;
    const summary = document.querySelector("[data-theme-summary]");
    const label = event.submitter.dataset.themeLabel || event.submitter.textContent.trim();
    summary.setAttribute("aria-label", `${form.getAttribute("aria-label")}: ${label}`);
    const name = summary.querySelector("[data-theme-name]");
    if (name) name.textContent = label;
    form.closest("[data-menu]").open = false;
    summary.focus();
});

// Side panel: collapse to icons (remembered in this browser); on a phone the menu button opens the panel.
(() => {
    const root = document.documentElement;
    const toggle = document.querySelector("[data-side-toggle]");
    const label = document.querySelector("[data-side-label]");
    const sync = () => {
        const collapsed = root.classList.contains("hm-collapsed");
        if (toggle) {
            toggle.setAttribute("aria-expanded", String(!collapsed));
            const text = collapsed ? label?.dataset.expand : label?.dataset.collapse;
            if (text) { toggle.setAttribute("aria-label", text); toggle.title = text; label.textContent = text; }
        }
    };
    toggle?.addEventListener("click", () => {
        const collapsed = root.classList.toggle("hm-collapsed");
        try { localStorage.setItem("hm-side", collapsed ? "collapsed" : "expanded"); } catch { /* private mode: not remembered */ }
        sync();
    });
    sync();
    // Folded link groups stay folded on the next page (the layout folds them before the panel shows), unless the page
    // is one of theirs. Only a click on the group's heading is saved: browsers also fire "toggle" when a page loads
    // with a group open, and saving that would undo the member's choice.
    for (const group of document.querySelectorAll("[data-side-group]")) {
        const key = "hm-side-" + group.dataset.sideGroup;
        let clicked = false;
        group.querySelector(":scope > summary")?.addEventListener("click", () => { clicked = true; });
        group.addEventListener("toggle", () => {
            if (!clicked) return;
            clicked = false;
            try { localStorage.setItem(key, group.open ? "open" : "closed"); } catch { /* not remembered */ }
        });
    }
    const menu = document.querySelector("[data-side-menu]");
    menu?.addEventListener("click", () => {
        const open = root.classList.toggle("hm-side-open");
        menu.setAttribute("aria-expanded", String(open));
    });
})();

// Sub-tabs inside a section (votes: Active, New vote, Results): one panel at a time, arrow keys move between tabs,
// and an address that points into a panel opens it. Without scripts every panel stays on the page with its heading.
for (const list of document.querySelectorAll("[data-tabs]")) {
    const root = list.parentElement;
    const buttons = [...list.querySelectorAll("[data-tab]")];
    const panels = buttons.map(button => document.getElementById(button.dataset.tab)).filter(Boolean);
    const select = (id, focus = false) => {
        for (const button of buttons) {
            const on = button.dataset.tab === id;
            button.setAttribute("aria-selected", String(on));
            button.tabIndex = on ? 0 : -1;
            if (on && focus) button.focus();
        }
        for (const panel of panels) panel.classList.toggle("is-shown", panel.id === id);
    };
    const fromAddress = () => {
        const id = decodeURIComponent(location.hash.slice(1));
        const target = id ? document.getElementById(id) : null;
        const panel = target && panels.find(item => item === target || item.contains(target));
        if (panel) select(panel.id);
    };
    list.hidden = false;
    root.classList.add("hm-subtabs-on");
    select(list.dataset.defaultTab || buttons[0]?.dataset.tab);
    fromAddress();
    window.addEventListener("hashchange", fromAddress);
    for (const button of buttons) button.addEventListener("click", () => select(button.dataset.tab));
    list.addEventListener("keydown", event => {
        const index = buttons.indexOf(document.activeElement);
        if (index < 0) return;
        const next = { ArrowRight: index + 1, ArrowLeft: index - 1, Home: 0, End: buttons.length - 1 }[event.key];
        if (next === undefined) return;
        event.preventDefault();
        select(buttons[(next + buttons.length) % buttons.length].dataset.tab, true);
    });
    for (const link of root.querySelectorAll("[data-tab-link]"))
        link.addEventListener("click", event => { event.preventDefault(); select(link.dataset.tabLink, true); });
}

// Group tabs: with scripts on, one section shows at a time, picked by the address (#events, #settings…).
// Without scripts every section stays on the page and the tabs work as anchors.
(() => {
    const tabs = document.querySelector("[data-group-tabs]");
    if (!tabs) return;
    const panels = [...document.querySelectorAll("[data-group-panel]")];
    const links = [...tabs.querySelectorAll("a[data-tab]")];
    const fallback = tabs.dataset.defaultTab || "overview";
    const keysOf = panel => panel.dataset.groupPanel.split(" ");
    const show = () => {
        const id = decodeURIComponent(location.hash.slice(1));
        let key = links.some(link => link.dataset.tab === id) ? id : null;
        if (!key && id) {
            const target = document.getElementById(id);
            const panel = target?.closest("[data-group-panel]");
            if (panel) key = keysOf(panel).includes(fallback) ? fallback : keysOf(panel)[0];
        }
        key ||= fallback;
        if (!panels.some(panel => keysOf(panel).includes(key))) key = fallback;
        for (const panel of panels) panel.classList.toggle("is-shown", keysOf(panel).includes(key));
        for (const link of links) link.setAttribute("aria-current", link.dataset.tab === key ? "page" : "false");
        document.body.classList.add("hm-tabbed");
    };
    window.addEventListener("hashchange", show);
    show();

    // When the tabs no longer fit one row they wrap; then each row stretches to the full width.
    const measure = () => {
        const tops = new Set(links.map(link => link.offsetTop));
        tabs.classList.toggle("is-wrapped", tops.size > 1);
    };
    if ("ResizeObserver" in window) new ResizeObserver(measure).observe(tabs);
    else window.addEventListener("resize", measure);
    document.fonts?.ready.then(measure);
    measure();
})();

// Weekly day editor: a 30-hour track (the day plus the early hours of the next) drawn over the server-rendered
// range list. The list's inputs stay the source of truth, so saving and the no-JavaScript form behave the same.
for (const editor of document.querySelectorAll("[data-week-editor]")) {
    // The track shows the day plus the next morning (30h). It grows in 6h steps, up to the whole next day, when a
    // range ends later, so an overnight range never sticks out of the track (which used to scroll the card sideways).
    const BASE_TRACK = 30, MAX_TRACK = 48, STEP = 0.25, MIN = 0.25;
    let TRACK = BASE_TRACK;
    const list = editor.querySelector("[data-range-list]");
    const track = editor.querySelector("[data-track]");
    const empty = editor.querySelector("[data-track-empty]");
    const axis = editor.querySelector(".hm-weditor__axis");
    const nextDay = editor.querySelector(".hm-weditor__nextday");
    const template = editor.querySelector("[data-range-template]");
    const addButton = editor.querySelector("[data-add-range]");
    const labels = editor.dataset;
    const blocks = new Map();
    let selected = null;
    let serial = 0;

    const toHours = value => value ? Number(value.slice(0, 2)) + Number(value.slice(3, 5)) / 60 : null;
    const toTime = hours => {
        let minutes = Math.round(hours * 60) % 1440;
        if (minutes < 0) minutes += 1440;
        return `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
    };
    const snap = hours => Math.round(hours / STEP) * STEP;
    const clamp = (value, low, high) => Math.min(Math.max(value, low), high);
    const items = () => [...list.querySelectorAll("[data-range-item]")];
    const field = (item, name) => item.querySelector(`[data-range-${name}]`);
    // From and Until are 24-hour hour/minute selects; "--" as the hour means the time is empty.
    const getTime = (item, which) => {
        const pair = field(item, which);
        const hour = pair.querySelector("[data-time-hour]").value;
        return hour ? `${hour}:${pair.querySelector("[data-time-minute]").value || "00"}` : "";
    };
    const setTime = (item, which, value) => {
        const pair = field(item, which);
        const [hour, minute] = value.split(":");
        const minutes = pair.querySelector("[data-time-minute]");
        if (![...minutes.options].some(option => option.value === minute)) {
            const option = new Option(minute, minute);
            const next = [...minutes.options].find(existing => existing.value > minute);
            minutes.add(option, next ?? null);
        }
        pair.querySelector("[data-time-hour]").value = hour;
        minutes.value = minute;
    };
    const quiet = item => (field(item, "type")?.value ?? field(item, "kind").value) === "dnd";
    const tentative = item => !quiet(item) && field(item, "kind").value === "tentative";

    const read = item => {
        const start = toHours(getTime(item, "start")), end = toHours(getTime(item, "end"));
        if (start === null || end === null) return null;
        if (start === 0 && end === 0) return { start: 0, end: 24, allDay: true };
        return { start, end: end <= start ? end + 24 : end, allDay: false };
    };
    const write = (item, start, end) => {
        setTime(item, "start", toTime(start));
        setTime(item, "end", toTime(end));
    };
    const duration = range => {
        const minutes = Math.round((range.end - range.start) * 60);
        return minutes % 60 ? `${Math.floor(minutes / 60)}h ${minutes % 60}m` : `${minutes / 60}h`;
    };
    const describe = (item, range) => {
        const kind = quiet(item) ? labels.labelDnd : tentative(item) ? labels.labelTentative : labels.labelDefinite;
        if (range.allDay) return `${labels.labelAllDay} · ${kind}`;
        const next = range.end >= 24 ? `${labels.nextDay} ` : "";
        return `${toTime(range.start)} → ${next}${toTime(range.end)} · ${duration(range)} · ${kind}`;
    };

    // Neighbours limit dragging so ranges never overlap on the track.
    const bounds = item => {
        const range = read(item);
        let low = 0, high = MAX_TRACK;
        for (const other of items()) {
            if (other === item) continue;
            const span = read(other);
            if (!span) continue;
            if (span.start < range.start) low = Math.max(low, span.end);
            else high = Math.min(high, span.start);
        }
        return { low, high };
    };

    const place = (item, range) => {
        const block = blocks.get(item);
        block.style.left = `${range.start / TRACK * 100}%`;
        block.style.width = `${(range.end - range.start) / TRACK * 100}%`;
        block.classList.toggle("is-tentative", tentative(item));
        block.classList.toggle("is-dnd", quiet(item));
        block.classList.toggle("is-selected", item === selected);
        block.setAttribute("aria-pressed", String(item === selected));
        const text = describe(item, range);
        block.setAttribute("aria-label", text);
        block.querySelector(".hm-weditor__label").textContent = range.allDay ? labels.labelAllDay : `${toTime(range.start)}–${toTime(range.end)}`;
        for (const [handle, value, label] of [[block.handles[0], range.start, labels.labelStart], [block.handles[1], range.end, labels.labelEnd]]) {
            handle.setAttribute("aria-valuenow", String(value));
            handle.setAttribute("aria-valuetext", `${label} ${toTime(value)}${value > 24 ? ` (${labels.nextDay})` : ""}`);
        }
        const preview = field(item, "preview-line");
        if (preview) preview.textContent = `${labels.day} · ${text}`;
        const summary = item.querySelector("[data-select-range]");
        summary.textContent = text;
    };

    const drag = (item, mode, event) => {
        event.preventDefault();
        event.stopPropagation();
        select(item, false);
        const start = read(item);
        const { low, high } = bounds(item);
        const rect = track.getBoundingClientRect();
        const origin = (event.clientX - rect.left) / rect.width * TRACK;
        let edgeTimer = 0, last = event;
        const target = event.currentTarget;
        try { target.setPointerCapture(event.pointerId); } catch { /* synthetic or already released pointer */ }
        const move = moveEvent => {
            last = moveEvent;
            const at = (moveEvent.clientX - rect.left) / rect.width * TRACK;
            let { start: from, end: until } = start;
            if (mode === "start") from = clamp(snap(at), Math.max(low, until - 24 + (until > 24 ? MIN : 0)), Math.min(until - MIN, 24 - MIN));
            else if (mode === "end") until = clamp(snap(at), from + MIN, Math.min(high, from + 24 - (from === 0 ? 0 : MIN), TRACK));
            else {
                const length = until - from;
                from = clamp(snap(start.start + at - origin), low, Math.min(24 - MIN, high - length, TRACK - length));
                until = from + length;
            }
            write(item, from, until);
            place(item, read(item));
            // Holding a range at the right edge opens up 6 more hours of the next day every 400ms, like auto-scroll.
            const atEdge = mode !== "start" && moveEvent.clientX >= rect.right - 8 && TRACK < MAX_TRACK;
            if (atEdge && !edgeTimer)
                edgeTimer = setInterval(() => {
                    if (TRACK >= MAX_TRACK || last.clientX < rect.right - 8) { clearInterval(edgeTimer); edgeTimer = 0; return; }
                    setTrack(TRACK + 6);
                    move(last);
                }, 400);
        };
        const stop = () => {
            clearInterval(edgeTimer);
            target.removeEventListener("pointermove", move);
            target.removeEventListener("pointerup", stop);
            target.removeEventListener("pointercancel", stop);
            render();
        };
        target.addEventListener("pointermove", move);
        target.addEventListener("pointerup", stop);
        target.addEventListener("pointercancel", stop);
    };

    const nudge = (item, which, event) => {
        const steps = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1 }[event.key];
        if (!steps && event.key !== "Home" && event.key !== "End") return;
        event.preventDefault();
        const range = read(item);
        const { low, high } = bounds(item);
        const delta = (steps ?? 0) * (event.shiftKey ? 1 : STEP);
        if (which === "start") {
            const min = Math.max(low, range.end - 24), max = Math.min(range.end - MIN, 24 - MIN);
            range.start = event.key === "Home" ? min : event.key === "End" ? max : clamp(range.start + delta, min, max);
        } else {
            const min = range.start + MIN, max = Math.min(high, range.start + 24 - (range.start === 0 ? 0 : MIN), MAX_TRACK);
            range.end = event.key === "Home" ? min : event.key === "End" ? max : clamp(range.end + delta, min, max);
        }
        write(item, range.start, range.end);
        setTrack(Math.max(TRACK, hoursNeeded()));
        place(item, read(item));
    };

    const blockFor = item => {
        if (blocks.has(item)) return blocks.get(item);
        const block = document.createElement("div");
        block.className = "hm-weditor__block";
        block.tabIndex = 0;
        block.setAttribute("role", "button");
        const label = document.createElement("span");
        label.className = "hm-weditor__label";
        block.append(label);
        block.handles = ["start", "end"].map(which => {
            const handle = document.createElement("span");
            handle.className = `hm-weditor__handle hm-weditor__handle--${which}`;
            handle.tabIndex = 0;
            handle.setAttribute("role", "slider");
            handle.setAttribute("aria-valuemin", "0");
            handle.setAttribute("aria-valuemax", String(TRACK));
            handle.setAttribute("aria-label", which === "start" ? labels.labelStart : labels.labelEnd);
            handle.addEventListener("pointerdown", event => drag(item, which, event));
            handle.addEventListener("keydown", event => nudge(item, which, event));
            handle.addEventListener("focus", () => { if (selected !== item) select(item, false); });
            block.append(handle);
            return handle;
        });
        block.addEventListener("pointerdown", event => {
            if (event.target !== block && event.target !== label) return;
            if (selected === item) drag(item, "move", event);
            else select(item);
        });
        block.addEventListener("keydown", event => {
            if (event.target !== block) return;
            if (event.key === "Enter" || event.key === " ") { event.preventDefault(); select(item); }
        });
        track.append(block);
        blocks.set(item, block);
        return block;
    };

    const hoursNeeded = () => {
        const latest = Math.max(0, ...items().map(read).filter(Boolean).map(range => range.end));
        return Math.min(MAX_TRACK, BASE_TRACK + Math.ceil(Math.max(0, latest - BASE_TRACK) / 6) * 6);
    };
    const setTrack = hours => {
        if (hours === TRACK) return;
        TRACK = hours;
        const next = `${24 / TRACK * 100}%`;
        track.style.setProperty("--hm-next", next);
        track.style.setProperty("--hm-cols", String(TRACK / 3));
        if (nextDay) nextDay.style.left = next;
        const step = TRACK > BASE_TRACK ? 6 : 3;
        axis.replaceChildren(...Array.from({ length: TRACK / step + 1 }, (_, index) => {
            const hour = index * step;
            const label = document.createElement("span");
            label.textContent = String(hour % 24).padStart(2, "0");
            label.style.left = `${hour / TRACK * 100}%`;
            if (hour > 24) label.className = "hm-weditor__next";
            return label;
        }));
        for (const [item, block] of blocks) {
            const range = read(item);
            if (range) place(item, range);
            for (const handle of block.handles) handle.setAttribute("aria-valuemax", String(TRACK));
        }
    };

    function render() {
        setTrack(hoursNeeded());
        const current = items();
        for (const [item, block] of blocks)
            if (!current.includes(item)) { block.remove(); blocks.delete(item); }
        let shown = 0;
        for (const item of current) {
            item.classList.toggle("is-selected", item === selected);
            const summary = item.querySelector("[data-select-range]");
            summary.hidden = item === selected;
            const range = read(item);
            if (!range) {
                blocks.get(item)?.remove();
                blocks.delete(item);
                summary.textContent = "–";
                continue;
            }
            blockFor(item);
            place(item, range);
            shown++;
        }
        empty.hidden = shown > 0;
    }

    function select(item, focusFields = true) {
        selected = item;
        render();
        if (focusFields && item) field(item, "start").querySelector("select").focus({ preventScroll: true });
        // Only scroll vertically: an inline scroll here once moved the whole card sideways.
        if (item) track.scrollIntoView({ block: "nearest", inline: "nearest" });
    }

    const prepare = item => {
        const suffix = `x${serial++}`;
        for (const element of item.querySelectorAll("[id]")) {
            const old = element.id;
            element.id = `${old}-${suffix}`;
            item.querySelector(`[for="${old}"]`)?.setAttribute("for", element.id);
            for (const described of item.querySelectorAll(`[aria-describedby="${old}"]`)) described.setAttribute("aria-describedby", element.id);
        }
        for (const button of item.querySelectorAll("[data-all-day], [data-remove-range], [data-select-range]")) button.hidden = false;
        item.querySelector("[data-select-range]").addEventListener("click", () => select(item));
        item.querySelector("[data-remove-range]").addEventListener("click", () => {
            const position = items().indexOf(item);
            item.remove();
            const rest = items();
            selected = rest[Math.min(position, rest.length - 1)] ?? null;
            render();
            (selected ? blocks.get(selected) : addButton)?.focus();
        });
        item.querySelector("[data-all-day]").addEventListener("click", () => {
            write(item, 0, 24);
            render();
        });
        return item;
    };

    // Free time starts at 18:00 when that's open, otherwise in the first gap of an hour or more; do not disturb
    // starts with the night (23:00–07:00 of the next morning, then shorter).
    const freeSlot = (starts, lengths) => {
        const taken = items().map(read).filter(Boolean).sort((a, b) => a.start - b.start);
        const fits = (from, until) => until <= TRACK && taken.every(range => until <= range.start || from >= range.end);
        for (const from of starts)
            for (const length of lengths)
                if (fits(from, from + length)) return [from, from + length];
        return null;
    };
    const addRange = (dnd, button) => {
        const slot = dnd ? freeSlot([23, 22, 0, 13], [8, 6, 3, 1]) : freeSlot([18, 19, 20, 21, 12, 9, 6, 0, 22, 23], [3, 2, 1]);
        if (!slot) return;
        const item = prepare(template.content.firstElementChild.cloneNode(true));
        const type = field(item, "type");
        if (type) type.value = dnd ? "dnd" : "free";
        list.append(item);
        write(item, slot[0], slot[1]);
        select(item);
    };
    const addDnd = editor.querySelector("[data-add-dnd]");
    addButton.addEventListener("click", () => addRange(false));
    addDnd?.addEventListener("click", () => addRange(true));

    list.addEventListener("input", render);
    list.addEventListener("change", render);

    // Enhance: drop the empty fallback row, show the track and tools, and collapse unselected ranges.
    for (const item of items()) {
        if (item.dataset.blank === "true" && !read(item)) item.remove();
        else prepare(item);
    }
    editor.classList.add("is-enhanced");
    editor.querySelector("[data-track-board]").hidden = false;
    addButton.hidden = false;
    if (addDnd) addDnd.hidden = false;
    render();
}

// ---------------------------------------------------------------------------------------------------------------
// Shared listbox behaviour for the pickers below: arrow keys move, Enter picks, Escape closes.
const listbox = (list, onPick) => {
    let active = -1;
    const options = () => [...list.querySelectorAll("[role=option]:not([aria-disabled=true])")];
    const highlight = index => {
        const all = options();
        active = all.length === 0 ? -1 : (index + all.length) % all.length;
        all.forEach((option, position) => option.classList.toggle("is-active", position === active));
        all[active]?.scrollIntoView({ block: "nearest" });
        return all[active];
    };
    list.addEventListener("mousedown", event => event.preventDefault());
    list.addEventListener("click", event => {
        const option = event.target.closest("[role=option]");
        if (option && option.getAttribute("aria-disabled") !== "true") onPick(option);
    });
    return {
        reset: (index = -1) => highlight(index),
        get active() { return options()[active]; },
        keydown(event) {
            if (event.key === "ArrowDown") { event.preventDefault(); return highlight(active + 1), true; }
            if (event.key === "ArrowUp") { event.preventDefault(); return highlight(active - 1), true; }
            if (event.key === "Home" && event.ctrlKey) { event.preventDefault(); return highlight(0), true; }
            if (event.key === "End" && event.ctrlKey) { event.preventDefault(); return highlight(-1), true; }
            return false;
        }
    };
};
let pickerSerial = 0;

// ---------------------------------------------------------------------------------------------------------------
// Searchable dropdowns: <select data-picker> keeps posting its value; a button and a filterable list replace the
// native menu, which is long and hard to scan for servers with many channels or roles.
for (const select of document.querySelectorAll("select[data-picker]")) {
    const id = `picker-${pickerSerial++}`;
    const colors = JSON.parse(select.dataset.pickerColors || "{}");
    const wrap = document.createElement("div");
    wrap.className = "hm-picker";
    select.before(wrap);
    wrap.append(select);
    select.classList.add("hm-picker__native");
    select.tabIndex = -1;
    select.setAttribute("aria-hidden", "true");

    const button = document.createElement("button");
    button.type = "button";
    button.className = "hm-select hm-picker__button";
    button.id = `${select.id || id}-picker`;
    button.setAttribute("aria-haspopup", "listbox");
    button.setAttribute("aria-expanded", "false");
    for (const name of ["aria-invalid", "aria-describedby"])
        if (select.hasAttribute(name)) button.setAttribute(name, select.getAttribute(name));
    const label = select.id ? document.querySelector(`label[for="${select.id}"]`) : null;
    if (label) {
        label.htmlFor = button.id;
        label.id ||= `${button.id}-label`;
        // Name the button "label, current value" so screen readers announce what is selected.
        button.setAttribute("aria-labelledby", `${label.id} ${button.id}`);
    }

    const panel = document.createElement("div");
    panel.className = "hm-picker__panel";
    panel.hidden = true;
    const search = document.createElement("input");
    search.type = "search";
    search.className = "hm-input hm-picker__search";
    search.placeholder = select.dataset.pickerSearch || "";
    search.setAttribute("aria-label", select.dataset.pickerSearch || "");
    search.setAttribute("aria-controls", `${id}-list`);
    search.autocomplete = "off";
    const list = document.createElement("ul");
    list.className = "hm-picker__list";
    list.id = `${id}-list`;
    list.setAttribute("role", "listbox");
    if (label) list.setAttribute("aria-labelledby", label.id);
    const empty = document.createElement("p");
    empty.className = "hm-picker__empty";
    empty.textContent = select.dataset.pickerEmpty || "";
    empty.hidden = true;
    const searchable = select.options.length > 7;
    if (searchable) panel.append(search);
    panel.append(list, empty);
    wrap.append(button, panel);

    const decorate = (element, option) => {
        element.replaceChildren();
        const value = option.value;
        if (colors[value]) {
            const dot = document.createElement("span");
            dot.className = "hm-role-dot";
            dot.style.background = colors[value];
            element.append(dot);
        }
        const text = document.createElement("span");
        text.className = "hm-picker__text";
        text.textContent = option.text;
        element.append(text);
        element.classList.toggle("is-default", value === "" || value === "0");
    };
    const sync = () => decorate(button, select.options[select.selectedIndex] ?? select.options[0]);

    const build = filter => {
        const query = filter.trim().toLowerCase();
        list.replaceChildren();
        for (const option of select.options) {
            if (query && !option.text.toLowerCase().includes(query)) continue;
            const item = document.createElement("li");
            item.setAttribute("role", "option");
            item.className = "hm-picker__option";
            item.dataset.value = option.value;
            item.id = `${id}-${option.index}`;
            item.setAttribute("aria-selected", String(option.selected));
            decorate(item, option);
            item.insertAdjacentHTML("beforeend", '<svg class="hm-icon hm-picker__check" viewBox="0 0 24 24" aria-hidden="true"><path d="m5 12 5 5 9-10"/></svg>');
            list.append(item);
        }
        empty.hidden = list.children.length > 0;
        const selected = [...list.children].findIndex(item => item.getAttribute("aria-selected") === "true");
        nav.reset(selected >= 0 ? selected : 0);
    };

    const close = (focus = true) => {
        if (panel.hidden) return;
        panel.hidden = true;
        wrap.classList.remove("is-open");
        button.setAttribute("aria-expanded", "false");
        if (focus) button.focus();
    };
    const pick = item => {
        if (select.value !== item.dataset.value) {
            select.value = item.dataset.value;
            select.dispatchEvent(new Event("input", { bubbles: true }));
            select.dispatchEvent(new Event("change", { bubbles: true }));
            sync();
        }
        close();
    };
    const nav = listbox(list, pick);
    const open = () => {
        for (const other of document.querySelectorAll(".hm-picker.is-open")) other.dispatchEvent(new Event("picker-close"));
        search.value = "";
        build("");
        panel.hidden = false;
        wrap.classList.add("is-open");
        button.setAttribute("aria-expanded", "true");
        (searchable ? search : list).focus({ preventScroll: true });
        nav.active?.scrollIntoView({ block: "nearest" });
    };
    wrap.addEventListener("picker-close", () => close(false));
    list.tabIndex = -1;

    button.addEventListener("click", () => panel.hidden ? open() : close());
    button.addEventListener("keydown", event => {
        if (["ArrowDown", "ArrowUp", "Enter", " "].includes(event.key)) { event.preventDefault(); open(); }
    });
    const keys = event => {
        if (event.key === "Escape") { event.preventDefault(); event.stopPropagation(); close(); return; }
        if (event.key === "Tab") { close(false); return; }
        if (event.key === "Enter") { event.preventDefault(); if (nav.active) pick(nav.active); return; }
        nav.keydown(event);
    };
    search.addEventListener("keydown", keys);
    list.addEventListener("keydown", keys);
    // Typing in a search box changes nothing that is saved, so keep it from marking the form as edited.
    search.addEventListener("input", event => { event.stopPropagation(); build(search.value); });
    document.addEventListener("pointerdown", event => { if (!wrap.contains(event.target)) close(false); });
    select.addEventListener("change", sync);
    sync();
}

// ---------------------------------------------------------------------------------------------------------------
// Text boxes with suggestions (time zones): a filtered list instead of the browser's datalist, which shows hundreds
// of entries at once. Typing anything else still works.
for (const input of document.querySelectorAll("input[list]")) {
    const source = document.getElementById(input.getAttribute("list"));
    if (!source) continue;
    const values = [...source.options].map(option => option.value);
    const id = `combo-${pickerSerial++}`;
    input.removeAttribute("list");
    input.setAttribute("role", "combobox");
    input.setAttribute("aria-autocomplete", "list");
    input.setAttribute("aria-expanded", "false");
    input.setAttribute("aria-controls", `${id}-list`);
    const wrap = document.createElement("div");
    wrap.className = "hm-combo hm-combo--plain";
    input.before(wrap);
    wrap.append(input);
    const list = document.createElement("ul");
    list.className = "hm-combo__list";
    list.id = `${id}-list`;
    list.setAttribute("role", "listbox");
    list.hidden = true;
    wrap.append(list);

    const close = () => { list.hidden = true; input.setAttribute("aria-expanded", "false"); input.removeAttribute("aria-activedescendant"); };
    const pick = option => {
        input.value = option.dataset.value;
        input.dispatchEvent(new Event("input", { bubbles: true }));
        input.dispatchEvent(new Event("change", { bubbles: true }));
        close();
    };
    const nav = listbox(list, pick);
    const show = () => {
        const query = input.value.trim().toLowerCase().replaceAll(" ", "_");
        const matches = values.filter(value => !query || value.toLowerCase().includes(query))
            .sort((a, b) => Number(!a.toLowerCase().startsWith(query)) - Number(!b.toLowerCase().startsWith(query)))
            .slice(0, 40);
        list.replaceChildren(...matches.map((value, index) => {
            const item = document.createElement("li");
            item.setAttribute("role", "option");
            item.className = "hm-combo__option";
            item.id = `${id}-${index}`;
            item.dataset.value = value;
            const slash = value.indexOf("/");
            item.innerHTML = slash > 0 ? `<span class="hm-combo__region"></span><b></b>` : "<b></b>";
            if (slash > 0) item.firstChild.textContent = value.slice(0, slash + 1);
            item.querySelector("b").textContent = slash > 0 ? value.slice(slash + 1).replaceAll("_", " ") : value;
            return item;
        }));
        list.hidden = matches.length === 0;
        input.setAttribute("aria-expanded", String(!list.hidden));
        nav.reset(-1);
    };
    input.addEventListener("focus", show);
    input.addEventListener("input", event => { if (event.isTrusted) show(); });
    input.addEventListener("blur", close);
    input.addEventListener("keydown", event => {
        if (event.key === "Escape" && !list.hidden) { event.preventDefault(); event.stopPropagation(); close(); return; }
        if (event.key === "Enter" && !list.hidden && nav.active) { event.preventDefault(); pick(nav.active); return; }
        if (list.hidden && event.key === "ArrowDown") { show(); }
        if (nav.keydown(event)) input.setAttribute("aria-activedescendant", nav.active?.id ?? "");
    });
}

// ---------------------------------------------------------------------------------------------------------------
// Followed teams and Twitch channels: rows with a remove button and an add box over a one-per-line textarea.
for (const editor of document.querySelectorAll("[data-list-editor]")) {
    const kind = editor.dataset.kind;
    const max = Number(editor.dataset.max);
    const labels = editor.dataset;
    const textarea = editor.querySelector("textarea");
    const items = editor.querySelector("[data-list-items]");
    const emptyText = editor.querySelector("[data-list-empty]");
    const add = editor.querySelector("[data-list-add]");
    const input = editor.querySelector("[data-list-input]");
    const commit = editor.querySelector("[data-list-commit]");
    const options = editor.querySelector("[data-list-options]");
    const status = editor.querySelector("[data-list-status]");
    const textView = editor.querySelector("[data-list-text]");
    const foot = editor.querySelector("[data-list-foot]");
    const toggle = editor.querySelector("[data-list-toggle]");
    const count = editor.querySelector("[data-list-count]");
    const known = new Map(JSON.parse(labels.known || "[]").map(team => [team.id, team]));
    const format = (template, ...values) => values.reduce((text, value, index) => text.replace(`{${index}}`, value), template);
    let textMode = false;

    const lines = () => textarea.value.split("\n").map(line => line.trim()).filter(Boolean);
    const setLines = next => {
        textarea.value = next.join("\n");
        textarea.dispatchEvent(new Event("input", { bubbles: true }));
        render();
    };
    const idOf = line => { const match = /#\s*(\d+)\s*$/.exec(line) ?? /^(\d+)$/.exec(line); return match ? Number(match[1]) : null; };
    const handleOf = value => {
        let text = value.trim();
        const url = /^(?:https?:\/\/)?(?:www\.)?twitch\.tv\/([^/?#\s]+)\/?$/i.exec(text);
        if (url) text = url[1];
        return /^[A-Za-z0-9_]{1,25}$/.test(text) ? text.toLowerCase() : null;
    };
    const keyOf = line => kind === "teams" ? (idOf(line) !== null ? `#${idOf(line)}` : line.toLowerCase()) : (handleOf(line) ?? line.toLowerCase());
    const say = (text, tone = "") => { status.textContent = text; status.dataset.tone = tone; };

    const row = (line, index) => {
        const item = document.createElement("li");
        item.className = "hm-listedit__item";
        const mark = document.createElement("span");
        mark.className = "hm-listedit__mark";
        mark.setAttribute("aria-hidden", "true");
        const main = document.createElement("span");
        main.className = "hm-listedit__main";
        const title = document.createElement("span");
        title.className = "hm-listedit__title";
        const meta = document.createElement("span");
        meta.className = "hm-listedit__meta";
        let name = line;
        if (kind === "teams") {
            const id = idOf(line);
            const team = id !== null ? known.get(id) : null;
            name = team?.name ?? (line.replace(/#\s*\d+\s*$/, "").trim() || `#${id}`);
            if (team?.image) {
                const logo = document.createElement("img");
                logo.src = team.image; logo.alt = ""; logo.loading = "lazy"; logo.referrerPolicy = "no-referrer";
                logo.addEventListener("error", () => logo.remove());
                mark.append(logo);
            } else mark.textContent = (team?.acronym || name).replace(/[^\p{L}\p{N}]/gu, "").slice(0, 3).toUpperCase() || "?";
            meta.textContent = id === null ? labels.labelUnresolved
                : [team?.acronym && team.acronym !== name ? team.acronym : null, `#${id}`, team?.location].filter(Boolean).join(" · ");
            if (id === null) item.classList.add("is-pending");
        } else {
            const handle = handleOf(line);
            name = handle ?? line;
            mark.innerHTML = '<svg class="hm-icon" viewBox="0 0 24 24"><path d="M5 3.5 3.5 7v12.5h4.5V22l2.5-2.5h3.5L20.5 13V3.5zM11 8v5M15.5 8v5"/></svg>';
            meta.textContent = handle ? `twitch.tv/${handle}` : labels.labelInvalid;
            if (!handle) item.classList.add("is-invalid");
        }
        title.textContent = name;
        main.append(title, meta);
        const remove = document.createElement("button");
        remove.type = "button";
        remove.className = "hm-btn hm-btn--ghost hm-listedit__remove";
        remove.setAttribute("aria-label", format(labels.labelRemove, name));
        remove.innerHTML = '<svg class="hm-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14"/></svg>';
        remove.addEventListener("click", () => {
            const next = lines();
            next.splice(index, 1);
            setLines(next);
            say(format(labels.labelRemoved, name));
            (items.children[Math.min(index, items.children.length - 1)]?.querySelector("button") ?? input).focus();
        });
        item.append(mark, main, remove);
        return item;
    };

    function render() {
        const current = lines();
        items.replaceChildren(...current.map(row));
        items.hidden = textMode || current.length === 0;
        emptyText.hidden = textMode || current.length > 0;
        add.hidden = textMode;
        textView.hidden = !textMode;
        const full = current.length >= max;
        input.disabled = full;
        commit.disabled = full;
        input.placeholder = full ? labels.labelFull : input.getAttribute("aria-label");
        count.textContent = format(labels.labelCount, current.length, max);
        count.classList.toggle("is-over", current.length > max);
    }

    const append = line => {
        const current = lines();
        if (current.length >= max) return say(labels.labelFull, "warn"), false;
        if (current.some(existing => keyOf(existing) === keyOf(line))) return say(labels.labelDuplicate, "warn"), false;
        setLines([...current, line]);
        say("");
        return true;
    };

    // Twitch: validate and add on Enter or the Add button.
    const addTyped = () => {
        const value = input.value.trim();
        if (!value) return;
        if (kind === "twitch") {
            const handle = handleOf(value);
            if (!handle) return say(labels.labelInvalid, "error");
            if (append(handle)) input.value = "";
            return;
        }
        if (searchNav?.active) return pickTeam(searchNav.active);
        if (append(value)) { input.value = ""; closeOptions(); }
    };

    // Teams: search as you type; pick a result, or press Enter to add the name as typed (resolved on save).
    let searchNav = null, timer = 0, request = null;
    const closeOptions = () => { options.hidden = true; input.setAttribute("aria-expanded", "false"); input.removeAttribute("aria-activedescendant"); };
    const pickTeam = option => {
        const team = JSON.parse(option.dataset.team);
        known.set(team.id, team);
        if (append(team.line)) input.value = "";
        closeOptions();
        input.focus();
    };
    if (kind === "teams") {
        searchNav = listbox(options, pickTeam);
        const search = async query => {
            request?.abort();
            request = new AbortController();
            say(labels.labelSearching);
            try {
                const response = await fetch(`${labels.searchUrl}&q=${encodeURIComponent(query)}`, { signal: request.signal, headers: { Accept: "application/json" } });
                if (!response.ok) throw new Error(String(response.status));
                const teams = await response.json();
                if (input.value.trim() !== query) return;
                const taken = new Set(lines().map(keyOf));
                options.replaceChildren(...teams.map((team, index) => {
                    const item = document.createElement("li");
                    item.setAttribute("role", "option");
                    item.className = "hm-combo__option hm-combo__team";
                    item.id = `${input.id}-option-${index}`;
                    item.dataset.team = JSON.stringify(team);
                    const already = taken.has(`#${team.id}`);
                    if (already) { item.setAttribute("aria-disabled", "true"); item.title = labels.labelDuplicate; }
                    const logo = team.image ? `<img src="" alt="" loading="lazy" referrerpolicy="no-referrer">` : `<span class="hm-combo__badge"></span>`;
                    item.innerHTML = `${logo}<span class="hm-combo__name"><b></b><small></small></span><span class="hm-combo__id"></span>`;
                    if (team.image) { const img = item.querySelector("img"); img.src = team.image; img.addEventListener("error", () => img.remove()); }
                    else item.querySelector(".hm-combo__badge").textContent = (team.acronym || team.name).slice(0, 3).toUpperCase();
                    item.querySelector("b").textContent = team.name;
                    item.querySelector("small").textContent = [team.acronym, team.location].filter(Boolean).join(" · ");
                    item.querySelector(".hm-combo__id").textContent = already ? "✓" : `#${team.id}`;
                    return item;
                }));
                options.hidden = teams.length === 0;
                input.setAttribute("aria-expanded", String(!options.hidden));
                searchNav.reset(teams.findIndex(team => !taken.has(`#${team.id}`)));
                say(teams.length === 0 ? labels.labelNone : "");
            } catch (error) {
                if (error.name === "AbortError") return;
                closeOptions();
                say(labels.labelUnavailable, "warn");
            }
        };
        input.addEventListener("input", () => {
            clearTimeout(timer);
            const query = input.value.trim();
            if (query.length < 2) { closeOptions(); say(""); return; }
            timer = setTimeout(() => search(query), 250);
        });
        input.addEventListener("blur", () => setTimeout(closeOptions, 120));
    }
    input.addEventListener("keydown", event => {
        if (event.key === "Enter") { event.preventDefault(); addTyped(); return; }
        if (event.key === "Escape" && searchNav && !options.hidden) { event.preventDefault(); event.stopPropagation(); closeOptions(); return; }
        if (searchNav && !options.hidden && searchNav.keydown(event)) input.setAttribute("aria-activedescendant", searchNav.active?.id ?? "");
    });
    commit.addEventListener("click", addTyped);
    input.addEventListener("input", event => event.stopPropagation());

    toggle.addEventListener("click", () => {
        textMode = !textMode;
        toggle.setAttribute("aria-pressed", String(textMode));
        toggle.querySelector("span").textContent = textMode ? labels.labelList : labels.labelText;
        render();
        (textMode ? textarea : input).focus();
    });
    textarea.addEventListener("input", event => { if (event.isTrusted) render(); });

    // Switching a list to Custom starts from what it inherited, so one team can be removed without retyping the rest.
    const field = editor.closest(".hm-mode-field");
    field?.addEventListener("change", event => {
        if (event.target.matches("input[type=radio][value=custom]") && lines().length === 0 && labels.defaults) {
            textarea.value = labels.defaults;
            render();
        }
    });

    foot.hidden = false;
    render();
}

// ---------------------------------------------------------------------------------------------------------------
// New event: spell the schedule out in plain language before anything is created, filter the member list, and
// show how many people the submit button will invite. The form works without this; the server checks everything.
for (const form of document.querySelectorAll("[data-event-form]")) {
    const labels = form.dataset;
    const box = form.querySelector("[data-event-summary-box]");
    const summary = form.querySelector("[data-event-summary]");
    const detail = form.querySelector("[data-event-summary-detail]");
    const submit = form.querySelector("[data-event-submit]");
    const value = name => form.querySelector(`[name="${name}"]:checked`)?.value ?? form.querySelector(`[name="${name}"]`)?.value ?? "";
    const format = (template, ...values) => values.reduce((text, item, index) => text.replaceAll(`{${index}}`, item), template);
    const join = items => items.length < 2 ? (items[0] ?? "") : format(labels.labelAnd, items.slice(0, -1).join(", "), items.at(-1));
    const parse = text => /^\d{4}-\d{2}-\d{2}$/.test(text) ? new Date(`${text}T12:00:00`) : null;
    const locale = document.documentElement.lang || undefined;
    const filter = form.querySelector("[data-people-filter]");
    const people = [...form.querySelectorAll("[data-person]")];
    const peopleCount = form.querySelector("[data-people-count]");

    const update = () => {
        const repeat = value("Repeat");
        const start = parse(value("StartDate"));
        const until = parse(value("Until"));
        const from = `${value("StartHour")}:${value("StartMinute")}`, to = `${value("EndHour")}:${value("EndMinute")}`;
        const times = `${from}–${to}${to <= from ? ` (${labels.labelNextDay})` : ""}`;
        const zone = form.querySelector("[data-event-zone]")?.value.trim() || form.querySelector("[data-event-zone]")?.placeholder || "";
        const days = [...form.querySelectorAll("[name=Weekdays]:checked")];
        let text = "", note = "";
        if (start) {
            const longDate = start.toLocaleDateString(locale, { weekday: "long", day: "numeric", month: "long", year: "numeric" });
            const untilText = until?.toLocaleDateString(locale, { day: "numeric", month: "short", year: "numeric" }) ?? "…";
            if (repeat === "once") text = format(labels.labelOnce, longDate, times);
            else if (repeat === "daily") text = format(labels.labelDaily, times, untilText);
            else text = format(labels.labelWeekly, days.length ? join(days.map(day => day.dataset.dayName)) : "…", times, untilText);
            if (repeat !== "once") {
                if (repeat === "weekly" && days.length === 0) note = labels.labelPickDays;
                else if (!until || until < start) note = labels.labelPickUntil;
                else {
                    const wanted = new Set(days.map(day => day.value));
                    const names = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
                    let count = 0;
                    for (const day = new Date(start); day <= until; day.setDate(day.getDate() + 1))
                        if (repeat === "daily" || wanted.has(names[day.getDay()])) count++;
                    note = format(labels.labelDates, count);
                }
            }
            text += ` · ${zone}`;
        }
        box.hidden = !text;
        summary.textContent = text;
        detail.textContent = note;
        detail.hidden = !note;

        const audience = value("Audience");
        const invited = audience === "group"
            ? Number(form.querySelector("select[name=GroupId]")?.selectedOptions[0]?.dataset.count ?? 0)
            : form.querySelectorAll("[name=Invitees]:checked").length;
        if (peopleCount) peopleCount.textContent = audience === "people" ? `${form.querySelectorAll("[name=Invitees]:checked").length}` : "";
        const label = invited > 0 ? format(labels.labelInvite, invited) : labels.labelCreate;
        submit.lastChild.textContent = label;
    };

    if (filter) {
        filter.hidden = people.length < 8;
        filter.addEventListener("input", event => {
            event.stopPropagation();
            const query = filter.value.trim().toLowerCase();
            for (const person of people) person.hidden = !!query && !person.dataset.person.includes(query);
        });
    }
    form.addEventListener("input", update);
    form.addEventListener("change", update);
    update();
}

// Steam pictures: newer games have no picture at the fixed address, so a failed one asks the dashboard for the
// address Steam's store lists; when that fails too, the placeholder behind it shows. Pictures that failed before
// this script ran are caught by the "complete but empty" check.
const gameArtFailed = image => {
    const fallback = image.dataset.artFallback;
    if (fallback && !image.dataset.artTried) {
        image.dataset.artTried = "1";
        image.src = fallback;
    } else {
        image.hidden = true;
    }
};
for (const image of document.querySelectorAll("[data-game-art]")) {
    image.addEventListener("error", () => gameArtFailed(image));
    if (image.complete && image.naturalWidth === 0 && image.currentSrc) gameArtFailed(image);
}

// ---------------------------------------------------------------------------------------------------------------
// Availability copying: drag a weekly day onto another day, or a marked calendar date onto another date. The day you
// drop on is replaced; a dialog says so first. "Copy to" menus also get quick picks.
(() => {
    const dialog = document.querySelector("[data-drop-dialog]");
    for (const form of document.querySelectorAll("[data-drop-form]")) {
        const scope = form.closest(".hm-card") ?? document;
        const targets = [...scope.querySelectorAll("[data-drop-day], [data-drop-date]")];
        if (!targets.length) continue;
        const key = target => target.dataset.dropDay ?? target.dataset.dropDate;
        scope.querySelectorAll("[data-drag-tip]").forEach(tip => { tip.hidden = false; });
        let source = null;
        const clear = () => targets.forEach(target => target.classList.remove("is-drop-target", "is-dragging"));
        const submit = (from, to) => {
            form.querySelector("[data-drop-from]").value = key(from);
            form.querySelectorAll("[data-drop-to]").forEach(input => { input.value = key(to); });
            if (!dialog?.showModal) { form.submit(); return; }
            const replace = to.dataset.hasHours === "true";
            const mode = replace ? "replace" : "copy";
            dialog.querySelector("[data-drop-message]").textContent = dialog.dataset[mode]
                .replaceAll("{0}", from.dataset.dayName).replaceAll("{1}", to.dataset.dayName);
            const ok = dialog.querySelector("[data-drop-ok]");
            const label = ok.querySelector("[data-drop-ok-label]");
            label.textContent = label.dataset[mode];
            ok.classList.toggle("hm-btn--danger", replace);
            ok.classList.toggle("hm-btn--primary", !replace);
            dialog.returnValue = "";
            dialog.onclose = () => { if (dialog.returnValue === "ok") form.submit(); };
            dialog.showModal();
        };
        for (const target of targets) {
            target.addEventListener("dragstart", event => {
                if (target.getAttribute("draggable") !== "true") { event.preventDefault(); return; }
                source = target;
                target.classList.add("is-dragging");
                event.dataTransfer.effectAllowed = "copy";
                event.dataTransfer.setData("text/plain", key(target));
            });
            target.addEventListener("dragend", () => { source = null; clear(); });
            target.addEventListener("dragover", event => {
                if (!source || source === target) return;
                event.preventDefault();
                event.dataTransfer.dropEffect = "copy";
                target.classList.add("is-drop-target");
            });
            target.addEventListener("dragleave", event => {
                if (!target.contains(event.relatedTarget)) target.classList.remove("is-drop-target");
            });
            target.addEventListener("drop", event => {
                event.preventDefault();
                const from = source;
                clear();
                if (from && from !== target) submit(from, target);
            });
        }
    }

    for (const menu of document.querySelectorAll("[data-copy-to]")) {
        const quick = menu.querySelector("[data-copy-quick]");
        quick.hidden = false;
        const boxes = [...menu.querySelectorAll('input[name="copyTo"]')];
        const submit = menu.querySelector('button[value="copy-weekly"]');
        const sync = () => { submit.disabled = !boxes.some(box => box.checked); };
        quick.addEventListener("click", event => {
            const pick = event.target.closest("[data-pick]")?.dataset.pick;
            if (!pick) return;
            for (const box of boxes)
                box.checked = pick === "all" || (pick === "weekend") === (box.dataset.weekend === "true");
            sync();
        });
        menu.addEventListener("change", sync);
        sync();
    }

    // "Repeat through" is only posted while its checkbox is ticked.
    for (const toggle of document.querySelectorAll("[data-repeat-toggle]")) {
        const input = toggle.form?.querySelector('[name="through"]');
        if (!input) continue;
        const sync = () => { input.disabled = !toggle.checked; };
        toggle.addEventListener("change", () => { sync(); if (toggle.checked) input.focus(); });
        sync();
    }

    // Game news: filter the cards by name.
    const search = document.querySelector("[data-news-search]");
    if (search) {
        search.hidden = false;
        const cards = [...document.querySelectorAll("[data-news-name]")];
        search.querySelector("input").addEventListener("input", event => {
            const query = event.target.value.trim().toLowerCase();
            for (const card of cards) card.hidden = query !== "" && !card.dataset.newsName.includes(query);
            const none = document.querySelector("[data-news-none]");
            if (none) none.hidden = cards.some(card => !card.hidden);
        });
    }
})();

// Pop-over panels ("Copy to", confirmations): open upwards when there's no room below, keep one open at a time, and
// close when a click or keyboard focus moves somewhere else on the page.
(() => {
    const panels = () => document.querySelectorAll("details.hm-copyto[open], details.hm-confirm:not(.hm-confirm--inline)[open]");
    const closeOthers = keep => { for (const details of panels()) if (details !== keep) details.open = false; };
    for (const details of document.querySelectorAll("details.hm-copyto, details.hm-confirm:not(.hm-confirm--inline)")) {
        details.addEventListener("toggle", () => {
            if (!details.open) return;
            closeOthers(details);
            const panel = details.querySelector(".hm-copyto__panel, .hm-confirm__panel");
            const up = details.classList.contains("hm-copyto") ? "hm-copyto--up" : "hm-confirm--up";
            details.classList.remove(up);
            if (!panel || getComputedStyle(panel).position !== "absolute") return;
            const below = window.innerHeight - details.getBoundingClientRect().bottom;
            if (panel.offsetHeight + 16 > below && details.getBoundingClientRect().top > panel.offsetHeight + 16)
                details.classList.add(up);
        });
    }
    const outside = event => { for (const details of panels()) if (!details.contains(event.target)) details.open = false; };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("focusin", outside);
})();

// ---------------------------------------------------------------------------------------------------------------
// New event: show who's free on the chosen date (the group's members or the picked people) and a time band over the
// board. Dragging the band, its edges, or clicking an hour sets From and Until; changing the selects moves the band.
(() => {
    const box = document.querySelector("[data-event-board]");
    const form = box?.closest("form");
    if (!box || !form) return;
    const body = box.querySelector("[data-event-board-body]");
    const field = name => form.querySelector(`[name="${name}"]`);
    const STEP = 0.25; // 15 minutes
    const snap = hours => Math.round(hours / STEP) * STEP;
    const pad = value => String(value).padStart(2, "0");

    const read = () => {
        const start = Number(field("StartHour").value) + Number(field("StartMinute").value) / 60;
        let end = Number(field("EndHour").value) + Number(field("EndMinute").value) / 60;
        if (end <= start) end += 24;
        return [start, end];
    };
    const setTime = (which, hours) => {
        hours = ((hours % 24) + 24) % 24;
        const hour = Math.floor(hours + 1e-6), minute = Math.round((hours - hour) * 60);
        field(`${which}Hour`).value = pad(hour);
        const minutes = field(`${which}Minute`);
        if (![...minutes.options].some(option => option.value === pad(minute))) minutes.add(new Option(pad(minute), pad(minute)));
        minutes.value = pad(minute);
    };
    const write = (start, end) => {
        setTime("Start", start);
        setTime("End", end);
        form.dispatchEvent(new Event("change", { bubbles: true }));
        draw();
    };
    const draw = () => {
        const [start, end] = read();
        const width = Math.min(end, 24) - start;
        for (const pick of body.querySelectorAll("[data-pick]")) {
            pick.hidden = false;
            pick.style.left = `${start / 24 * 100}%`;
            pick.style.width = `${Math.max(width, STEP) / 24 * 100}%`;
            pick.classList.toggle("hm-tgrid__pick--next", end > 24);
        }
        const label = body.querySelector("[data-pick-label]");
        if (label) label.textContent = `${pad(Math.floor(start))}:${pad(Math.round(start % 1 * 60))}–${pad(Math.floor(end % 24))}:${pad(Math.round(end % 1 * 60))}`;
    };

    // Drag: the band's middle moves it, its outer 12px resize it; a click elsewhere on a track moves the band there.
    let drag = null;
    body.addEventListener("pointerdown", event => {
        const track = event.target.closest(".hm-tgrid__track, .hm-tgrid__hours");
        if (!track || !body.querySelector("[data-event-slider]")) return;
        const rect = track.getBoundingClientRect();
        const at = (event.clientX - rect.left) / rect.width * 24;
        const [start, end] = read();
        const pick = event.target.closest("[data-pick]");
        let mode = "move";
        if (pick) {
            const box = pick.getBoundingClientRect();
            if (event.clientX - box.left < 12) mode = "start";
            else if (box.right - event.clientX < 12) mode = "end";
        } else {
            const length = end - start;
            const from = Math.min(Math.max(snap(at - length / 2), 0), 24 - STEP);
            write(from, from + length);
        }
        drag = { mode, rect, origin: at, start: read()[0], end: read()[1] };
        track.setPointerCapture?.(event.pointerId);
        event.preventDefault();
    });
    body.addEventListener("pointermove", event => {
        if (!drag) return;
        const delta = snap((event.clientX - drag.rect.left) / drag.rect.width * 24 - drag.origin);
        let { start, end } = drag;
        if (drag.mode === "move") {
            const length = end - start;
            start = Math.min(Math.max(start + delta, 0), 24 - STEP);
            end = start + length;
        } else if (drag.mode === "start") start = Math.min(Math.max(start + delta, 0), end - STEP);
        else end = Math.min(Math.max(end + delta, start + STEP), start + 24 - STEP);
        write(start, end);
    });
    const stop = () => { drag = null; };
    body.addEventListener("pointerup", stop);
    body.addEventListener("pointercancel", stop);

    let timer = 0, request = 0;
    const load = () => {
        const params = new URLSearchParams();
        const date = field("StartDate").value;
        if (!date) { box.hidden = true; return; }
        params.set("date", date);
        const audience = form.querySelector('[name="Audience"]:checked')?.value ?? "group";
        if (audience === "group") {
            const group = field("GroupId")?.value;
            if (!group) { box.hidden = true; return; }
            params.set("group", group);
        } else {
            for (const box of form.querySelectorAll('[name="Invitees"]:checked')) params.append("invitees", box.value);
        }
        box.hidden = false;
        const ticket = ++request;
        body.setAttribute("aria-busy", "true");
        if (!body.firstElementChild) body.innerHTML = `<p class="hm-help">${box.dataset.loading}</p>`;
        fetch(`${box.dataset.url}?${params}`, { credentials: "same-origin" })
            .then(response => response.ok ? response.text() : Promise.reject())
            .then(html => { if (ticket !== request) return; body.innerHTML = html; draw(); })
            .catch(() => { if (ticket === request) body.innerHTML = `<p class="hm-help">${box.dataset.failed}</p>`; })
            .finally(() => body.removeAttribute("aria-busy"));
    };
    form.addEventListener("change", event => {
        const name = event.target.name;
        if (["StartHour", "StartMinute", "EndHour", "EndMinute"].includes(name)) { draw(); return; }
        if (["StartDate", "GroupId", "Audience", "Invitees"].includes(name)) { clearTimeout(timer); timer = setTimeout(load, 250); }
    });
    load();
})();

// Settings: live broadcast preferences, channel creation and announcement routing fixes.
(() => {
    // Ranking criteria: a checkable, reorderable list that writes "language,country,…" into the plain text field.
    for (const box of document.querySelectorAll("[data-priority]")) {
        const input = box.querySelector("[data-priority-input]");
        const list = box.querySelector("[data-priority-list]");
        if (!input || !list) continue;
        const sync = () => {
            input.value = [...list.children].filter(item => item.querySelector("input").checked)
                .map(item => item.dataset.criterion).join(",");
            input.dispatchEvent(new Event("input", { bubbles: true }));
        };
        list.hidden = false;
        input.type = "hidden";
        list.addEventListener("change", sync);
        list.addEventListener("click", event => {
            const button = event.target.closest("[data-move]");
            if (!button) return;
            const item = button.closest("li");
            const target = button.dataset.move === "-1" ? item.previousElementSibling : item.nextElementSibling?.nextElementSibling;
            if (button.dataset.move === "-1" && !target) return;
            list.insertBefore(item, target ?? null);
            button.focus();
            sync();
        });
    }

    // "Start from the community preferences" copies the shared lists into the custom fields.
    for (const button of document.querySelectorAll("[data-fill-defaults]")) {
        button.addEventListener("click", () => {
            const scope = button.closest(".hm-streams__lists");
            const fields = { StreamLanguages: button.dataset.languages, StreamCountries: button.dataset.countries, StreamTags: button.dataset.tags };
            for (const [name, value] of Object.entries(fields)) {
                const field = scope.querySelector(`[name$=".${name}"]`);
                if (!field) continue;
                field.value = value.split(",").join(", ");
                field.dispatchEvent(new Event("input", { bubbles: true }));
            }
        });
    }

    // Creating a channel replaces the channel choice, so the picker is disabled while it's ticked.
    for (const box of document.querySelectorAll("[data-create-channel]")) {
        const select = box.closest(".hm-field")?.querySelector("select");
        if (!select) continue;
        const sync = () => {
            select.disabled = box.checked;
            select.closest(".hm-field")?.classList.toggle("is-creating", box.checked);
        };
        box.addEventListener("change", sync);
        sync();
    }

    // Routing fixes tick the game's "create a channel" box and take you there.
    for (const button of document.querySelectorAll("[data-route-fix]")) {
        button.addEventListener("click", () => {
            const box = document.getElementById(button.dataset.routeFix);
            if (!box) return;
            box.checked = true;
            box.dispatchEvent(new Event("input", { bubbles: true }));
            box.dispatchEvent(new Event("change", { bubbles: true }));
            box.closest(".hm-field")?.scrollIntoView({ behavior: "smooth", block: "center" });
            box.focus({ preventScroll: true });
            button.disabled = true;
        });
    }
})();

// Votes: suggestion chips fill option fields, extra option fields appear on demand, and the member list filters.
(() => {
    for (const form of document.querySelectorAll("[data-poll-form]")) {
        const fields = [...form.querySelectorAll("[data-poll-option]")];
        const more = form.querySelector("[data-poll-more]");
        const visible = () => fields.filter(field => !field.hidden);
        const tidy = () => {
            // Keep the filled fields plus one empty one in view, at least four in total.
            const lastFilled = fields.reduce((last, field, index) => field.value.trim() ? index : last, -1);
            const show = Math.max(4, lastFilled + 2);
            fields.forEach((field, index) => { field.hidden = index >= show && !field.value.trim(); });
            if (more) more.hidden = visible().length >= fields.length;
        };
        more?.addEventListener("click", () => {
            const next = fields.find(field => field.hidden);
            if (next) { next.hidden = false; next.focus(); }
            if (more) more.hidden = visible().length >= fields.length;
        });
        form.addEventListener("input", event => { if (event.target.matches("[data-poll-option]")) tidy(); });

        for (const chip of form.querySelectorAll("[data-suggest]")) {
            chip.addEventListener("click", () => {
                const value = chip.dataset.suggest;
                const existing = fields.find(field => field.value.trim() === value);
                if (existing) {
                    existing.value = "";
                    chip.setAttribute("aria-pressed", "false");
                } else {
                    const empty = fields.find(field => !field.value.trim());
                    if (!empty) return;
                    empty.value = value;
                    chip.setAttribute("aria-pressed", "true");
                }
                // Close gaps so the options stay in the order they were picked.
                const values = fields.map(field => field.value.trim()).filter(Boolean);
                fields.forEach((field, index) => { field.value = values[index] ?? ""; });
                tidy();
            });
        }
        tidy();

        const audience = form.querySelector("[data-poll-audience]");
        if (audience) {
            const filter = audience.querySelector("[data-member-filter]");
            const people = [...audience.querySelectorAll("[data-member-name]")];
            const count = audience.querySelector("[data-member-count]");
            const template = count ? count.textContent : "";
            filter?.addEventListener("input", () => {
                const query = filter.value.trim().toLowerCase();
                for (const person of people) person.hidden = query !== "" && !person.dataset.memberName.includes(query);
            });
            audience.addEventListener("change", () => {
                const chosen = people.filter(person => person.querySelector("input").checked).length;
                if (count) count.textContent = chosen > 0 ? template + " · " + chosen + " ✓" : template;
            });
        }
    }
})();

// Votes: filter running votes and results by type (a normal vote or "will you buy").
(() => {
    for (const filter of document.querySelectorAll("[data-poll-filter]")) {
        const panel = filter.closest("[data-tab-panel]") ?? filter.parentElement;
        const chips = [...filter.querySelectorAll("[data-poll-filter-type]")];
        filter.hidden = false;
        for (const chip of chips) {
            chip.addEventListener("click", () => {
                const type = chip.dataset.pollFilterType;
                chips.forEach(other => other.setAttribute("aria-pressed", String(other === chip)));
                for (const item of panel.querySelectorAll("[data-poll-type]")) item.hidden = type !== "" && item.dataset.pollType !== type;
            });
        }
    }
})();

// Catalog search: find a game, series, film or anime and add it as a vote option or to the watchlist.
(() => {
    for (const box of document.querySelectorAll("[data-media-search]")) {
        const kind = box.querySelector("[data-media-kind]");
        const query = box.querySelector("[data-media-query]");
        const results = box.querySelector("[data-media-results]");
        const pollForm = box.closest("[data-poll-form]");
        const watchUrl = box.dataset.watchUrl;
        if (!kind || !query || !results) continue;
        box.hidden = false;
        let timer = 0, ticket = 0;

        const note = text => { results.replaceChildren(); const item = document.createElement("li"); item.className = "hm-subtle"; item.textContent = text; results.append(item); };
        const gameForm = box.closest("[data-game-form]");
        const add = item => {
            if (gameForm) {
                // A game from IGDB that is also on Steam keeps its Steam id, so Steam news and links keep working.
                gameForm.querySelector("[data-game-name]").value = item.title.slice(0, 60);
                gameForm.querySelector("[data-game-steam]").value = item.steam || (item.source === "steam" ? item.id : "");
                gameForm.querySelector("[data-game-provider]").value = item.steam ? "steam" : item.source;
                gameForm.querySelector("[data-game-id]").value = item.steam || item.id;
                gameForm.querySelector("[data-game-name]").dispatchEvent(new Event("input", { bubbles: true }));
                return;
            }
            if (pollForm) {
                const fields = [...pollForm.querySelectorAll("[data-poll-option]")];
                const empty = fields.find(field => !field.value.trim());
                if (!empty) return;
                empty.value = item.url ? item.title + " " + item.url : item.title;
                empty.hidden = false;
                empty.dispatchEvent(new Event("input", { bubbles: true }));
                return;
            }
            if (watchUrl) {
                const form = document.createElement("form");
                form.method = "post";
                form.action = watchUrl;
                const token = box.querySelector('input[name="__RequestVerificationToken"]');
                const values = { kind: item.kind, title: item.title, url: item.url ?? "", source: item.source, externalId: item.id };
                if (token) values.__RequestVerificationToken = token.value;
                for (const [name, value] of Object.entries(values)) {
                    const input = document.createElement("input");
                    input.type = "hidden"; input.name = name; input.value = value;
                    form.append(input);
                }
                document.body.append(form);
                form.submit();
            }
        };

        const search = () => {
            const text = query.value.trim();
            if (text.length < 2) { results.replaceChildren(); return; }
            const mine = ++ticket;
            results.setAttribute("aria-busy", "true");
            fetch(`${box.dataset.url}?kind=${encodeURIComponent(kind.value)}&q=${encodeURIComponent(text)}`, { credentials: "same-origin" })
                .then(response => response.ok ? response.json() : Promise.reject())
                .then(items => {
                    if (mine !== ticket) return;
                    if (items.length === 0) { note(box.dataset.empty); return; }
                    results.replaceChildren(...items.slice(0, 8).map(item => {
                        const row = document.createElement("li");
                        row.className = "hm-media-result";
                        if (item.image) {
                            const image = document.createElement("img");
                            image.src = item.image; image.alt = ""; image.loading = "lazy"; image.referrerPolicy = "no-referrer";
                            row.append(image);
                        }
                        const text = document.createElement("span");
                        const title = document.createElement("b"); title.textContent = item.title;
                        const details = document.createElement("small"); details.textContent = item.details || "";
                        text.append(title, details);
                        const button = document.createElement("button");
                        button.type = "button"; button.className = "hm-btn hm-btn--sm"; button.textContent = box.dataset.addLabel;
                        button.addEventListener("click", () => { add(item); button.disabled = true; });
                        row.append(text, button);
                        return row;
                    }));
                })
                .catch(() => { if (mine === ticket) note(box.dataset.failed); })
                .finally(() => results.removeAttribute("aria-busy"));
        };
        query.addEventListener("input", () => { clearTimeout(timer); timer = setTimeout(search, 350); });
        query.addEventListener("keydown", event => { if (event.key === "Enter") { event.preventDefault(); clearTimeout(timer); search(); } });
        kind.addEventListener("change", () => { if (query.value.trim()) search(); });
    }
})();

// Logs tab: local times, "Show older", and a live view that adds new entries every 10 seconds.
(() => {
    const list = document.querySelector("[data-logs]");
    if (!list) return;
    const timeFormat = new Intl.DateTimeFormat(document.documentElement.lang || undefined, { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit", second: "2-digit" });
    const localize = scope => {
        for (const time of scope.querySelectorAll("time[datetime]")) {
            const when = new Date(time.getAttribute("datetime"));
            if (!isNaN(when)) time.textContent = timeFormat.format(when);
        }
    };
    localize(list);

    const rowsUrl = list.dataset.rowsUrl;
    const more = document.querySelector("[data-logs-more]");
    const live = document.querySelector("[data-logs-live]");
    const ids = () => [...list.querySelectorAll("[data-log-id]")].map(row => Number(row.dataset.logId));
    const fetchRows = extra => fetch(rowsUrl + "&" + extra, { credentials: "same-origin" })
        .then(response => response.ok ? response.text().then(html => ({ html, hasMore: response.headers.get("X-Has-More") === "1" })) : Promise.reject());
    const parse = html => { const holder = document.createElement("div"); holder.innerHTML = html; localize(holder); return [...holder.children]; };

    more?.addEventListener("click", () => {
        const known = ids();
        if (known.length === 0) return;
        more.disabled = true;
        fetchRows("before=" + Math.min(...known))
            .then(({ html, hasMore }) => { list.append(...parse(html)); more.hidden = !hasMore; })
            .finally(() => { more.disabled = false; });
    });

    let timer = 0;
    const poll = () => {
        const known = ids();
        const after = known.length ? Math.max(...known) : 0;
        fetchRows("after=" + after).then(({ html }) => {
            const rows = parse(html);
            if (rows.length === 0) return;
            list.querySelector("[data-logs-empty]")?.remove();
            for (const row of rows) row.classList.add("is-new");
            list.prepend(...rows);
        }).catch(() => {});
    };
    live?.addEventListener("change", () => {
        clearInterval(timer);
        if (live.checked) { poll(); timer = setInterval(poll, 10000); }
    });
})();

// Buttons that need a second thought ask first; season pickers cap the episode field at the season's length.
(() => {
    document.addEventListener("click", event => {
        const button = event.target.closest("[data-confirm]");
        if (button && !window.confirm(button.dataset.confirm)) event.preventDefault();
    });
    for (const picker of document.querySelectorAll("[data-season-picker]")) {
        const episode = picker.form?.querySelector("[data-episode-input]");
        if (!episode) continue;
        picker.addEventListener("change", () => {
            const count = Number(picker.selectedOptions[0]?.dataset.episodes || 0);
            if (count > 0) episode.max = String(count);
            episode.value = "1";
        });
    }
})();

// ---------------------------------------------------------------------------------------------------------------
// My games: marks change nothing until Save. Changed rows are highlighted, the bar counts them, Undo puts them back
// and leaving the page with unsaved marks asks first. Sort menus apply as soon as they change.
(() => {
    for (const select of document.querySelectorAll("select[data-auto-submit]")) {
        select.addEventListener("change", () => select.form?.requestSubmit());
    }

    const form = document.querySelector("[data-marks-form]");
    const bar = document.querySelector("[data-marks-bar]");
    if (!form || !bar) return;
    const note = bar.querySelector("[data-marks-note]");
    const reset = bar.querySelector("[data-marks-reset]");
    const idle = note.textContent;
    // Rows can be added by "Load more", so the radios are looked up each time.
    const radios = () => [...document.querySelectorAll(`input[type="radio"][form="${form.id}"]`)];
    let saving = false;

    const changedRows = () => {
        const rows = new Set();
        for (const radio of radios()) {
            if (radio.checked !== (radio.dataset.initial === "1")) rows.add(radio.closest("li"));
        }
        return rows;
    };
    const refresh = () => {
        const rows = changedRows();
        for (const radio of radios()) radio.closest("li")?.classList.toggle("is-changed", rows.has(radio.closest("li")));
        bar.classList.toggle("is-dirty", rows.size > 0);
        reset.hidden = rows.size === 0;
        note.textContent = rows.size > 0 ? note.dataset.template.replace("{0}", String(rows.size)) : idle;
    };
    document.addEventListener("change", event => {
        if (event.target.matches?.(`input[type="radio"][form="${form.id}"]`)) refresh();
    });
    form.addEventListener("reset", () => setTimeout(refresh));
    // Only changed rows are sent, so a long list stays a small request.
    form.addEventListener("submit", () => {
        saving = true;
        const changed = changedRows();
        for (const input of document.querySelectorAll(`[form="${form.id}"][name^="k"], [form="${form.id}"][name^="m"]`))
            if (!changed.has(input.closest("li"))) input.disabled = true;
    });
    window.addEventListener("pageshow", () => {
        saving = false;
        for (const input of document.querySelectorAll(`[form="${form.id}"]:disabled`)) input.disabled = false;
    });
    window.addEventListener("beforeunload", event => {
        if (saving || changedRows().size === 0) return;
        event.preventDefault();
        event.returnValue = note.dataset.leave;
    });
})();

// Do not disturb: "All day" switches the time fields off, and the dates form lists what Save will add, one line
// per date (or one line for a run of whole days), so nothing is saved by surprise.
for (const form of document.querySelectorAll("[data-dnd-form]")) {
    const allDay = form.querySelector("[data-dnd-allday]");
    const times = form.querySelectorAll("[data-dnd-time]");
    const summary = form.querySelector("[data-dnd-summary]");
    const first = form.querySelector("[data-dnd-first]");
    const through = form.querySelector("[data-dnd-through]");
    const repeat = form.querySelector("[data-repeat-toggle]");
    const locale = document.documentElement.lang || undefined;
    const dayFormat = new Intl.DateTimeFormat(locale, { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
    const weekday = new Intl.DateTimeFormat(locale, { weekday: "short", timeZone: "UTC" });
    const parse = value => /^\d{4}-\d{2}-\d{2}$/.test(value || "") ? new Date(`${value}T00:00:00Z`) : null;
    const addDays = (date, count) => new Date(date.getTime() + count * 86400000);
    const describe = () => {
        if (!summary) return;
        const from = parse(first?.value);
        const until = repeat?.checked ? parse(through?.value) ?? from : from;
        const [start, end] = [...times].map(input => input.value);
        summary.hidden = !from;
        if (!from) return;
        const lines = [];
        if (!until || until < from || (!allDay.checked && (!start || !end || start === end))) {
            summary.textContent = summary.dataset.invalid;
            return;
        }
        const count = Math.round((until - from) / 86400000) + 1;
        if (allDay.checked) {
            lines.push(count === 1 ? `${dayFormat.format(from)} · ${summary.dataset.allDay}`
                : `${dayFormat.format(from)} – ${dayFormat.format(until)} · ${summary.dataset.allDay}`);
        } else {
            const overnight = end <= start;
            for (let index = 0; index < Math.min(count, 7); index++) {
                const date = addDays(from, index);
                lines.push(`${dayFormat.format(date)} · ${start} → ${overnight ? `${weekday.format(addDays(date, 1))} ` : ""}${end}`);
            }
            if (count > 7) lines.push(summary.dataset.more.replace("{0}", String(count - 7)));
        }
        const title = document.createElement("b");
        title.textContent = summary.dataset.title;
        const list = document.createElement("ul");
        for (const line of lines) {
            const item = document.createElement("li");
            item.textContent = line;
            list.append(item);
        }
        summary.replaceChildren(title, list);
    };
    const sync = () => { for (const input of times) input.disabled = allDay.checked; describe(); };
    allDay?.addEventListener("change", sync);
    form.addEventListener("input", describe);
    form.addEventListener("change", describe);
    sync();
}

// Game features list: the search box also filters the games as you type (the Search button still works without scripts).
for (const input of document.querySelectorAll("[data-game-filter]")) {
    const items = [...document.querySelectorAll("[data-game-name]")];
    input.addEventListener("input", () => {
        const query = input.value.trim().toLowerCase();
        for (const item of items) item.hidden = query !== "" && !item.dataset.gameName.includes(query);
    });
}

// Side panel order: move buttons work in place, and while Reorder is on, items can be dragged within their part of
// the panel. The order is saved in the same cookie the /nav-order fallback writes.
(() => {
    const nav = document.querySelector("[data-nav-order]");
    const toggle = document.querySelector("[data-nav-edit]");
    if (!nav || !toggle) return;
    const items = group => [...group.querySelectorAll(":scope > [data-nav-key]")];
    const save = () => {
        const keys = [...nav.querySelectorAll("[data-nav-key]")].map(item => item.dataset.navKey);
        const secure = location.protocol === "https:" ? "; Secure" : "";
        document.cookie = `hm_nav=${keys.join(".")}; Path=/; Max-Age=31536000; SameSite=Lax${secure}`;
    };
    const setDraggable = on => nav.querySelectorAll("[data-nav-key]").forEach(item => {
        if (on) item.setAttribute("draggable", "true"); else item.removeAttribute("draggable");
    });
    toggle.addEventListener("change", () => setDraggable(toggle.checked));

    document.addEventListener("click", event => {
        const button = event.target.closest?.('button[form="hm-nav-form"][name="move"]');
        if (!button) return;
        event.preventDefault();
        const item = button.closest("[data-nav-key]");
        const up = button.value.endsWith(":up");
        const sibling = up ? item.previousElementSibling : item.nextElementSibling;
        if (!sibling?.dataset.navKey) return;
        if (up) sibling.before(item); else sibling.after(item);
        save();
        button.focus();
    });
    document.querySelector("[data-nav-reset]")?.addEventListener("click", () => {
        // The default order comes from the server: drop the cookie and let the form reload the page.
        document.cookie = "hm_nav=; Path=/; Max-Age=0; SameSite=Lax";
    });

    let dragged = null;
    nav.addEventListener("dragstart", event => {
        dragged = event.target.closest?.("[data-nav-key]");
        if (!dragged || !toggle.checked) { dragged = null; return; }
        dragged.classList.add("is-dragging");
        event.dataTransfer.effectAllowed = "move";
        event.dataTransfer.setData("text/plain", dragged.dataset.navKey);
    });
    nav.addEventListener("dragover", event => {
        if (!dragged) return;
        const over = event.target.closest?.("[data-nav-key]");
        if (!over || over === dragged || over.parentElement !== dragged.parentElement) return;
        event.preventDefault();
        const box = over.getBoundingClientRect();
        if (event.clientY < box.top + box.height / 2) over.before(dragged); else over.after(dragged);
    });
    nav.addEventListener("drop", event => { if (dragged) event.preventDefault(); });
    nav.addEventListener("dragend", () => {
        if (!dragged) return;
        dragged.classList.remove("is-dragging");
        dragged = null;
        save();
    });
})();

// My games "Load more": fetch the link's page (it lists the first N games) and append the rows that aren't shown yet.
// Without scripts the link simply opens that page at the first new game.
document.addEventListener("click", async event => {
    const link = event.target.closest?.("[data-load-more-link]");
    if (!link || event.ctrlKey || event.metaKey || event.shiftKey) return;
    const list = document.querySelector("[data-load-list]");
    const box = link.closest("[data-load-more]");
    if (!list || !box) return;
    event.preventDefault();
    link.setAttribute("aria-disabled", "true");
    try {
        const answer = await fetch(link.href, { credentials: "same-origin" });
        if (!answer.ok) throw new Error(String(answer.status));
        const page = new DOMParser().parseFromString(await answer.text(), "text/html");
        const rows = [...page.querySelectorAll("[data-load-list] > li")];
        const first = list.children.length;
        const added = rows.slice(first).map(row => document.importNode(row, true));
        list.append(...added);
        for (const image of added.flatMap(row => [...row.querySelectorAll("img[data-game-art]")]))
            image.addEventListener("error", () => gameArtFailed(image));
        const url = new URL(link.href);
        url.hash = "";
        history.replaceState(history.state, "", url);
        for (const input of document.querySelectorAll('[data-marks-form] input[name="returnUrl"], [data-load-list] input[name="returnUrl"]'))
            input.value = url.pathname + url.search;
        const next = page.querySelector("[data-load-more]");
        if (next) box.replaceWith(document.importNode(next, true)); else box.remove();
        added[0]?.querySelector('input:not([type="hidden"]), button')?.focus({ preventScroll: true });
    } catch {
        location.href = link.href;
    }
});

// ---------------------------------------------------------------------------------------------------------------
// Picture fields: a button opens a window where a picture is dropped or chosen. Only PNG, JPEG and WebP files are
// taken (by extension and type); the picture is then dragged and zoomed to pick the square area to keep, which is
// saved as a new file in the form's field and sent. A picture can also be dropped on the field's preview.
(() => {
    const allowed = { png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", webp: "image/webp" };
    const maxSource = 20 * 1024 * 1024;
    for (const picker of document.querySelectorAll("[data-image-picker]")) {
        const input = picker.querySelector("[data-image-input]");
        const dialog = picker.querySelector("dialog");
        if (!input || !dialog?.showModal || typeof DataTransfer === "undefined") continue;
        const form = input.form;
        const source = picker.querySelector("[data-image-source]");
        const drop = picker.querySelector("[data-image-drop]");
        const crop = picker.querySelector("[data-image-crop]");
        const canvas = picker.querySelector("[data-image-canvas]");
        const zoom = picker.querySelector("[data-image-zoom]");
        const error = picker.querySelector("[data-image-error]");
        const apply = picker.querySelector("[data-image-apply]");
        const again = picker.querySelector("[data-image-again]");
        const preview = picker.querySelector("[data-image-preview]");
        const context = canvas.getContext("2d");
        const size = Number(picker.dataset.size) || 512;
        let image = null, name = "picture", cx = 0, cy = 0;

        input.hidden = true;
        picker.querySelector("[data-image-open]").hidden = false;
        picker.querySelector("[data-image-hint]").hidden = false;
        form?.querySelectorAll("[data-image-submit]").forEach(button => { button.hidden = true; });

        // The image's scale on the canvas: the shorter side fills the square, times the zoom.
        const scale = () => image ? canvas.width / Math.min(image.width, image.height) * Number(zoom.value) : 1;
        const clamp = () => {
            const half = canvas.width / 2 / scale();
            cx = Math.min(Math.max(cx, half), image.width - half);
            cy = Math.min(Math.max(cy, half), image.height - half);
        };
        const draw = () => {
            if (!image) return;
            clamp();
            const half = canvas.width / 2 / scale();
            context.clearRect(0, 0, canvas.width, canvas.height);
            context.drawImage(image, cx - half, cy - half, half * 2, half * 2, 0, 0, canvas.width, canvas.height);
        };
        const showError = text => { error.textContent = text; error.hidden = !text; };
        const reset = () => {
            image = null;
            crop.hidden = true;
            drop.hidden = false;
            again.hidden = true;
            apply.disabled = true;
            showError("");
        };
        const open = () => { reset(); dialog.showModal(); };

        const load = file => {
            showError("");
            if (!file) return;
            const extension = (file.name.split(".").pop() ?? "").toLowerCase();
            if (!allowed[extension] || (file.type && !Object.values(allowed).includes(file.type))) { showError(picker.dataset.errorType); return; }
            if (file.size > maxSource) { showError(picker.dataset.errorBig); return; }
            const url = URL.createObjectURL(file);
            const picture = new Image();
            picture.onload = () => {
                URL.revokeObjectURL(url);
                image = picture;
                name = file.name.replace(/\.[^.]+$/, "") || "picture";
                cx = picture.width / 2;
                cy = picture.height / 2;
                zoom.value = "1";
                drop.hidden = true;
                crop.hidden = false;
                again.hidden = false;
                apply.disabled = false;
                draw();
                canvas.focus({ preventScroll: true });
            };
            picture.onerror = () => { URL.revokeObjectURL(url); showError(picker.dataset.errorRead); };
            picture.src = url;
        };

        picker.querySelector("[data-image-open]").addEventListener("click", open);
        picker.querySelector("[data-image-browse]").addEventListener("click", () => source.click());
        again.addEventListener("click", () => { reset(); source.click(); });
        source.addEventListener("change", () => { load(source.files[0]); source.value = ""; });
        picker.querySelectorAll("[data-image-cancel]").forEach(button => button.addEventListener("click", () => dialog.close()));
        dialog.addEventListener("click", event => { if (event.target === dialog) dialog.close(); });

        // Drag and drop: anywhere on the open window, or on the field's preview (which opens the window).
        const dropOn = (element, opening) => {
            element.addEventListener("dragover", event => {
                if (![...event.dataTransfer.types].includes("Files")) return;
                event.preventDefault();
                event.dataTransfer.dropEffect = "copy";
                element.classList.add("is-drop-target");
            });
            element.addEventListener("dragleave", event => {
                if (!element.contains(event.relatedTarget)) element.classList.remove("is-drop-target");
            });
            element.addEventListener("drop", event => {
                if (!event.dataTransfer.files.length) return;
                event.preventDefault();
                element.classList.remove("is-drop-target");
                if (opening) open();
                load(event.dataTransfer.files[0]);
            });
        };
        dropOn(dialog, false);
        dropOn(preview, true);

        // Moving the picture: drag with a mouse or finger, the wheel or the slider zooms, arrow keys nudge.
        let drag = null;
        canvas.addEventListener("pointerdown", event => {
            if (!image) return;
            drag = { x: event.clientX, y: event.clientY, cx, cy };
            canvas.setPointerCapture(event.pointerId);
        });
        canvas.addEventListener("pointermove", event => {
            if (!drag) return;
            const ratio = canvas.width / canvas.getBoundingClientRect().width / scale();
            cx = drag.cx - (event.clientX - drag.x) * ratio;
            cy = drag.cy - (event.clientY - drag.y) * ratio;
            draw();
        });
        const stop = () => { drag = null; };
        canvas.addEventListener("pointerup", stop);
        canvas.addEventListener("pointercancel", stop);
        canvas.addEventListener("wheel", event => {
            if (!image) return;
            event.preventDefault();
            zoom.value = String(Math.min(4, Math.max(1, Number(zoom.value) * (event.deltaY < 0 ? 1.1 : 1 / 1.1))));
            draw();
        }, { passive: false });
        canvas.addEventListener("keydown", event => {
            const step = 20 / scale();
            const moves = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] };
            if (moves[event.key]) { event.preventDefault(); cx += moves[event.key][0]; cy += moves[event.key][1]; draw(); }
            else if (event.key === "+" || event.key === "=") { zoom.value = String(Math.min(4, Number(zoom.value) + 0.1)); draw(); }
            else if (event.key === "-") { zoom.value = String(Math.max(1, Number(zoom.value) - 0.1)); draw(); }
            else if (event.key === "Enter") { event.preventDefault(); apply.click(); }
        });
        zoom.addEventListener("input", draw);

        // Keeping the area: cut it at the saved size, put it in the form's field, show it and send the form.
        apply.addEventListener("click", () => {
            if (!image) return;
            const half = canvas.width / 2 / scale();
            const out = document.createElement("canvas");
            out.width = out.height = Math.max(1, Math.min(size, Math.round(half * 2)));
            out.getContext("2d").drawImage(image, cx - half, cy - half, half * 2, half * 2, 0, 0, out.width, out.height);
            apply.disabled = true;
            out.toBlob(blob => {
                if (!blob) { apply.disabled = false; showError(picker.dataset.errorRead); return; }
                const extension = blob.type === "image/webp" ? "webp" : blob.type === "image/jpeg" ? "jpg" : "png";
                const files = new DataTransfer();
                files.items.add(new File([blob], `${name}.${extension}`, { type: blob.type }));
                input.files = files.files;
                const shown = document.createElement("img");
                shown.alt = "";
                shown.src = URL.createObjectURL(blob);
                preview.replaceChildren(shown);
                dialog.close();
                if (form?.requestSubmit) form.requestSubmit(); else form?.submit();
            }, "image/webp", 0.92);
        });
    }
})();

// Clips: hide the length and favourite tags while a clip plays, and play one clip at a time.
for (const video of document.querySelectorAll("[data-clip-media] video")) {
    const media = video.closest("[data-clip-media]");
    video.addEventListener("play", () => {
        media.dataset.playing = "";
        for (const other of document.querySelectorAll("[data-clip-media] video")) if (other !== video) other.pause();
    });
    video.addEventListener("pause", () => delete media.dataset.playing);
    video.addEventListener("ended", () => delete media.dataset.playing);
}

// Activity charts: pointing at a day's bar shows its numbers in the line under the chart; leaving shows the whole period again.
for (const chart of document.querySelectorAll("[data-chart]")) {
    const read = chart.querySelector("[data-chart-read]");
    const bars = chart.querySelector(".hm-chart__bars");
    if (!read || !bars) continue;
    const show = (source) => {
        for (const part of read.querySelectorAll("[data-part]")) part.textContent = source.dataset[part.dataset.part] ?? "";
    };
    for (const bar of bars.querySelectorAll(".hm-chart__bar")) bar.addEventListener("mouseenter", () => show(bar));
    bars.addEventListener("mouseleave", () => show(read));
}

// Live updates: one event stream per visible tab (closed while the tab is hidden, so open tabs don't use up the browser's
// connections). "hello" carries the running version: after a release the tab reloads, or asks first if a form has unsaved
// typing. "notify" reloads the bell; "refresh" reloads the parts of the page marked data-live with that topic.
(() => {
    const body = document.body;
    const guild = body.dataset.liveGuild;
    if (!guild || !window.EventSource) return;
    let dirty = false;
    document.addEventListener("input", event => { if (event.target.closest("form")) dirty = true; });
    document.addEventListener("submit", () => { dirty = false; });

    const updated = () => {
        if (!dirty) { location.reload(); return; }
        if (document.querySelector("[data-live-updated]")) return;
        const note = document.createElement("div");
        note.className = "hm-live-note";
        note.setAttribute("role", "status");
        note.dataset.liveUpdated = "";
        note.innerHTML = `<span></span><button class="hm-btn hm-btn--primary" type="button"></button>`;
        note.querySelector("span").textContent = body.dataset.liveUpdatedText || "HappyMix was updated.";
        note.querySelector("button").textContent = body.dataset.liveReloadText || "Reload";
        note.querySelector("button").addEventListener("click", () => location.reload());
        document.body.append(note);
    };

    // The bell: opening it marks everything seen; a "notify" loads its count and list again.
    const bell = () => document.querySelector("[data-bell]");
    const markRead = () => {
        const current = bell();
        const count = current?.querySelector("[data-bell-count]");
        const form = current?.querySelector("[data-bell-read]");
        if (!count || count.hidden || !form) return;
        count.hidden = true;
        fetch(form.action, { method: "POST", body: new FormData(form), credentials: "same-origin" }).catch(() => {});
    };
    document.addEventListener("toggle", event => { if (event.target.matches?.("[data-bell]") && event.target.open) markRead(); }, true);
    const reloadBell = async () => {
        const current = bell();
        if (!current) return;
        try {
            const answer = await fetch(current.dataset.url, { credentials: "same-origin" });
            if (!answer.ok) return;
            const fresh = new DOMParser().parseFromString(await answer.text(), "text/html").querySelector("[data-bell]");
            if (!fresh) return;
            for (const part of ["[data-bell-count]", "[data-bell-panel]"]) {
                const target = current.querySelector(part), source = fresh.querySelector(part);
                if (!target || !source) continue;
                target.innerHTML = source.innerHTML;
                target.hidden = source.hidden;
            }
            current.querySelector("summary")?.setAttribute("aria-label", fresh.querySelector("summary")?.getAttribute("aria-label") ?? "");
            if (current.open) markRead();
        } catch { /* try again on the next notice */ }
    };

    // A live part is left alone while someone is using it (typing, a menu open, a video playing) and tried again later.
    const busy = element => element.contains(document.activeElement) && document.activeElement !== document.body
        || element.querySelector("details[open]")
        || [...element.querySelectorAll("video, audio")].some(media => !media.paused);
    const pending = new Set();
    let refreshing = null;
    const refresh = async () => {
        const topics = [...pending];
        const parts = [...document.querySelectorAll("[data-live][id]")]
            .filter(part => part.dataset.live.split(" ").some(topic => topics.includes(topic)));
        if (parts.length === 0) { pending.clear(); return; }
        const free = parts.filter(part => !busy(part));
        if (free.length === 0) { refreshing = setTimeout(() => { refreshing = null; refresh(); }, 5000); return; }
        pending.clear();
        try {
            const answer = await fetch(location.href, { credentials: "same-origin", headers: { "X-Live": "1" } });
            if (!answer.ok || answer.redirected) return;
            const page = new DOMParser().parseFromString(await answer.text(), "text/html");
            for (const part of free) {
                const fresh = page.getElementById(part.id);
                if (fresh) part.innerHTML = fresh.innerHTML;
            }
            document.dispatchEvent(new CustomEvent("hm:live-updated"));
        } catch { /* the next event tries again */ }
        if (free.length < parts.length) for (const topic of topics) pending.add(topic);
        if (pending.size > 0 && !refreshing) refreshing = setTimeout(() => { refreshing = null; refresh(); }, 5000);
    };

    let source = null;
    const open = () => {
        if (source) return;
        source = new EventSource(`/live/${guild}`);
        source.addEventListener("hello", event => { if (event.data && event.data !== body.dataset.version) updated(); });
        source.addEventListener("notify", reloadBell);
        source.addEventListener("refresh", event => {
            pending.add(event.data);
            if (!refreshing) refreshing = setTimeout(() => { refreshing = null; refresh(); }, 300);
        });
    };
    const close = () => { source?.close(); source = null; };
    document.addEventListener("visibilitychange", () => {
        if (document.hidden) close();
        else { open(); reloadBell(); }
    });
    if (!document.hidden) open();
})();


// Member card: a member's picture or name with data-member-card opens a small window with their status.
(() => {
    let pop = null, opener = null, loading = null;
    const close = () => {
        if (!pop || pop.hidden) return;
        pop.hidden = true;
        loading?.abort();
        opener?.setAttribute("aria-expanded", "false");
        opener = null;
    };
    const place = (button) => {
        const box = button.getBoundingClientRect(), width = pop.offsetWidth, height = pop.offsetHeight;
        let left = box.right + 8 + width > innerWidth ? box.left : box.right + 8;
        let top = box.right + 8 + width > innerWidth ? box.bottom + 6 : box.top;
        left = Math.max(8, Math.min(left, innerWidth - width - 8));
        top = Math.max(8, Math.min(top, innerHeight - height - 8));
        pop.style.left = left + "px";
        pop.style.top = top + "px";
    };
    const open = async (button) => {
        if (opener === button && !pop.hidden) { close(); return; }
        close();
        opener = button;
        button.setAttribute("aria-expanded", "true");
        pop.innerHTML = `<p class="hm-mcard-pop__wait">…</p>`;
        pop.hidden = false;
        place(button);
        loading = new AbortController();
        try {
            const response = await fetch(button.dataset.memberCard, { signal: loading.signal, headers: { "X-Requested-With": "fetch" } });
            if (!response.ok) throw new Error(String(response.status));
            pop.innerHTML = await response.text();
            place(button);
            pop.querySelector("a")?.focus({ preventScroll: true });
        } catch (error) {
            if (error.name !== "AbortError") close();
        }
    };
    document.addEventListener("click", (event) => {
        const button = event.target.closest("[data-member-card]");
        if (button) {
            if (!pop) {
                pop = document.createElement("div");
                pop.className = "hm-mcard-pop";
                pop.setAttribute("role", "dialog");
                pop.hidden = true;
                document.body.append(pop);
            }
            event.preventDefault();
            open(button);
        } else if (pop && !pop.hidden && !pop.contains(event.target)) {
            close();
        }
    });
    document.addEventListener("keydown", (event) => {
        if (event.key === "Escape" && pop && !pop.hidden) { const back = opener; close(); back?.focus(); }
    });
    // Every member's picture outside a link or button becomes a button, together with the name right after it.
    const enhance = (root) => {
        for (const avatar of root.querySelectorAll(".hm-avatar[data-member]")) {
            if (!avatar.dataset.member || avatar.closest("a, button, label, summary, .hm-who, [data-no-card]")) continue;
            const unit = avatar.parentElement?.classList.contains("hm-avstack") ? avatar.parentElement : avatar;
            const name = unit.nextElementSibling;
            const button = document.createElement("button");
            button.type = "button";
            button.className = "hm-who";
            button.dataset.memberCard = avatar.dataset.member;
            button.setAttribute("aria-haspopup", "dialog");
            unit.before(button);
            button.append(unit);
            if (name && /^(SPAN|STRONG|B)$/.test(name.tagName) && name.textContent.trim()
                && !name.querySelector("a, button, input, select, textarea, details")) {
                button.append(name);
            } else {
                button.title = avatar.closest("[title]")?.title || "";
                button.classList.add("hm-who--pic");
            }
        }
    };
    enhance(document);
    new MutationObserver((changes) => {
        for (const change of changes)
            for (const node of change.addedNodes)
                if (node.nodeType === 1 && (node.matches?.(".hm-avatar[data-member]") || node.querySelector?.(".hm-avatar[data-member]")))
                    enhance(node.parentElement ?? document);
    }).observe(document.body, { childList: true, subtree: true });
    addEventListener("resize", close);
    addEventListener("scroll", close, { passive: true, capture: true });
})();

// Settings: General and Esports are two parts of one form. Their tabs switch in place, so nothing typed is lost, and
// the address and the form's "tab" field follow, so saving comes back to the same tab. Without scripts the links reload.
(() => {
    const panels = [...document.querySelectorAll("[data-settings-panel]")];
    if (panels.length === 0) return;
    const input = document.querySelector("[data-settings-tab-input]");
    // Only tabs with a panel on this page switch in place; any other tab (Members) is an ordinary link.
    const keys = new Set(panels.map(panel => panel.dataset.settingsPanel));
    const tabs = [...document.querySelectorAll("[data-settings-tab]")].filter(tab => keys.has(tab.dataset.settingsTab));
    const show = (key) => {
        if (!keys.has(key)) return;
        for (const panel of panels) panel.hidden = panel.dataset.settingsPanel !== key;
        for (const tab of tabs) tab.setAttribute("aria-current", tab.dataset.settingsTab === key ? "page" : "false");
        if (input) input.value = key;
        const url = new URL(location.href);
        url.searchParams.set("tab", key);
        url.hash = "";
        history.replaceState(null, "", url);
    };
    for (const tab of tabs)
        tab.addEventListener("click", (event) => {
            if (event.ctrlKey || event.metaKey || event.shiftKey || event.button !== 0) return;
            event.preventDefault();
            show(tab.dataset.settingsTab);
        });
    // A link to a field in the other part (the error list, #cs2) opens that part first.
    const open = () => {
        const target = location.hash.length > 1 ? document.getElementById(decodeURIComponent(location.hash.slice(1))) : null;
        const panel = target?.closest("[data-settings-panel]");
        if (panel?.hidden) { show(panel.dataset.settingsPanel); target.scrollIntoView(); }
    };
    addEventListener("hashchange", open);
    document.addEventListener("click", (event) => {
        const link = event.target.closest?.('a[href^="#"]');
        if (!link) return;
        const target = document.getElementById(decodeURIComponent(link.getAttribute("href").slice(1)));
        const panel = target?.closest("[data-settings-panel]");
        if (panel?.hidden) show(panel.dataset.settingsPanel);
    });
    open();
})();

// Brackets: lines from each series to the one its winner plays next, drawn over the bracket and redrawn when it changes size.
(() => {
    const brackets = document.querySelectorAll("[data-bracket]");
    if (!brackets.length) return;
    const svgNs = "http://www.w3.org/2000/svg";
    function closeBets() { for (const open of document.querySelectorAll("details.hm-bk__bet[open]")) open.open = false; }
    const draw = (bracket) => {
        bracket.querySelector(":scope > .hm-bk__lines")?.remove();
        const svg = document.createElementNS(svgNs, "svg");
        svg.classList.add("hm-bk__lines");
        svg.setAttribute("aria-hidden", "true");
        svg.setAttribute("width", bracket.scrollWidth);
        svg.setAttribute("height", bracket.scrollHeight);
        const box = bracket.getBoundingClientRect();
        const at = (element) => {
            const rect = element.getBoundingClientRect();
            return { left: rect.left - box.left + bracket.scrollLeft, right: rect.right - box.left + bracket.scrollLeft,
                top: rect.top - box.top + bracket.scrollTop, bottom: rect.bottom - box.top + bracket.scrollTop };
        };
        // The middle of the two team rows, so the meta line under them doesn't pull the line down.
        const middle = (match) => {
            const teams = match.querySelectorAll(".hm-bk__team");
            return teams.length ? (at(teams[0]).top + at(teams[teams.length - 1]).bottom) / 2 : (at(match).top + at(match).bottom) / 2;
        };
        for (const match of bracket.querySelectorAll("[data-prev]")) {
            const to = at(match);
            const y2 = middle(match);
            for (const id of match.dataset.prev.split(" ").filter(Boolean)) {
                const before = bracket.querySelector(`[data-match="${CSS.escape(id)}"]`);
                if (!before) continue;
                const from = at(before);
                if (from.right > to.left) continue;
                const y1 = middle(before);
                const x = from.right + (to.left - from.right) / 2;
                const path = document.createElementNS(svgNs, "path");
                path.setAttribute("d", `M${from.right} ${y1}H${x}V${y2}H${to.left}`);
                svg.append(path);
            }
        }
        bracket.prepend(svg);
    };
    const observer = new ResizeObserver((entries) => { for (const entry of entries) draw(entry.target); });
    for (const bracket of brackets) {
        observer.observe(bracket);
        draw(bracket);
        // Logos arrive later and can change row heights.
        bracket.addEventListener("load", () => draw(bracket), true);
        // One bet form open at a time, under its button (it stays on screen); a click elsewhere or scrolling closes it.
        bracket.addEventListener("toggle", (event) => {
            const details = event.target;
            if (!details.matches?.("details.hm-bk__bet") || !details.open) return;
            for (const other of document.querySelectorAll("details.hm-bk__bet[open]")) if (other !== details) other.open = false;
            const form = details.querySelector(".hm-bk__betform");
            const button = details.querySelector("summary").getBoundingClientRect();
            const width = form.offsetWidth, height = form.offsetHeight;
            form.style.left = `${Math.max(8, Math.min(button.right - width, innerWidth - width - 8))}px`;
            form.style.top = `${button.bottom + 6 + height > innerHeight - 8 ? Math.max(8, button.top - height - 6) : button.bottom + 6}px`;
            form.querySelector("input[name=amount]")?.focus({ preventScroll: true });
        }, true);
        bracket.addEventListener("scroll", closeBets, { passive: true });
    }
    document.addEventListener("click", (event) => { if (!event.target.closest?.(".hm-bk__bet")) closeBets(); });
    addEventListener("scroll", closeBets, { passive: true });
    addEventListener("keydown", (event) => { if (event.key === "Escape") closeBets(); });
})();

// Inventory item filters: a ticked tag or a changed list applies at once (typed text waits for Apply or Enter); long tag
// lists can be searched; on small screens the filters start folded.
for (const form of document.querySelectorAll("form[data-autosubmit]")) {
    form.addEventListener("change", event => {
        const field = event.target;
        if (field.matches("[data-no-autosubmit], input[type=search], input[inputmode=decimal]")) return;
        form.requestSubmit();
    });
}
for (const input of document.querySelectorAll("[data-facet-find]")) {
    const list = input.parentElement.querySelector(".hm-facet__values");
    input.addEventListener("input", () => {
        const text = input.value.trim().toLowerCase();
        for (const item of list.children) item.hidden = text !== "" && !item.dataset.facetValue.includes(text);
    });
    input.addEventListener("keydown", event => { if (event.key === "Enter") event.preventDefault(); });
}
if (window.matchMedia("(max-width: 1100px)").matches)
    for (const filters of document.querySelectorAll("details[data-filters]")) filters.open = false;

// Soundpad: the wait before the next sound counting down.
for (const wait of document.querySelectorAll("[data-sp-wait]")) {
    let left = Number(wait.dataset.spWait);
    const text = wait.lastChild;
    const tick = setInterval(() => {
        left -= 1;
        if (left <= 0) { clearInterval(tick); wait.remove(); return; }
        if (text?.nodeType === Node.TEXT_NODE) text.textContent = text.textContent.replace(/\d+/, String(left));
    }, 1000);
}

// Soundpad trim: draws the sound's waveform and lets the admin drag the part to keep; the server cuts the file to it.
(() => {
    let audio;
    const context = () => audio ??= new AudioContext();
    for (const root of document.querySelectorAll("[data-sp-trim]")) {
        const max = Number(root.dataset.max) || 10;
        const input = root.querySelector("[data-sp-file]");
        const drop = root.querySelector("[data-sp-drop]");
        const box = root.querySelector("[data-sp-editor]");
        const wave = root.querySelector("[data-sp-wave]");
        const canvas = wave.querySelector("canvas");
        const selection = root.querySelector("[data-sp-sel]");
        const [shadeStart, shadeEnd] = root.querySelectorAll("[data-sp-shade]");
        const playhead = root.querySelector("[data-sp-playhead]");
        const times = root.querySelector("[data-sp-trim-times]");
        const message = root.querySelector("[data-sp-trim-msg]");
        const play = root.querySelector("[data-sp-trim-play]");
        const name = root.querySelector("[data-sp-trim-name]");
        const cutStart = root.querySelector("[data-sp-cut=start]");
        const cutEnd = root.querySelector("[data-sp-cut=end]");
        let buffer = null, start = 0, end = 0, source = null, frame = 0;
        const seconds = value => value.toFixed(1).replace(".", (0.5).toLocaleString().charAt(1)) + root.dataset.tSeconds;
        const say = text => { message.textContent = text; message.hidden = !text; };

        function draw() {
            if (!buffer) return;
            const ratio = window.devicePixelRatio || 1;
            const width = canvas.width = Math.max(1, Math.round(wave.clientWidth * ratio));
            const height = canvas.height = Math.round(wave.clientHeight * ratio);
            const g = canvas.getContext("2d");
            const data = buffer.getChannelData(0);
            const step = Math.max(1, Math.floor(data.length / width));
            g.fillStyle = getComputedStyle(root).getPropertyValue("--hm-c-violet") || "#afa2ff";
            for (let x = 0; x < width; x += 2) {
                let peak = 0;
                for (let i = x * step, last = Math.min(data.length, i + step * 2); i < last; i += 4) peak = Math.max(peak, Math.abs(data[i]));
                const bar = Math.max(ratio, peak * height * .92);
                g.fillRect(x, (height - bar) / 2, Math.max(1, ratio), bar);
            }
        }
        function show() {
            const length = buffer.duration;
            const left = start / length * 100, right = end / length * 100;
            selection.style.left = left + "%";
            selection.style.width = (right - left) + "%";
            shadeStart.style.width = left + "%";
            shadeEnd.style.width = (100 - right) + "%";
            times.textContent = `${seconds(start)} – ${seconds(end)} (${seconds(end - start)})`;
            const whole = start < .01 && end > length - .01;
            cutStart.value = whole ? 0 : Math.round(start * 1000);
            cutEnd.value = whole ? 0 : Math.round(end * 1000);
        }
        function stop() {
            if (source) { source.onended = null; try { source.stop(); } catch { } source = null; }
            cancelAnimationFrame(frame);
            playhead.hidden = true;
            play.classList.remove("is-playing");
        }
        async function load(bytes, label) {
            stop();
            buffer = null;
            say(root.dataset.tLoading);
            try {
                buffer = await context().decodeAudioData(bytes);
            } catch {
                box.hidden = true;
                if (drop) drop.hidden = false;
                cutStart.value = cutEnd.value = 0;
                say(root.dataset.tNoprev);
                return;
            }
            say("");
            if (label) name.textContent = label;
            if (drop) drop.hidden = true;
            box.hidden = false;
            start = 0;
            end = Math.min(buffer.duration, max);
            requestAnimationFrame(() => { draw(); show(); });
        }

        input?.addEventListener("change", async () => {
            const file = input.files?.[0];
            if (!file) return;
            const title = root.closest("form")?.querySelector("[name=name]");
            if (title && !title.value) title.placeholder = file.name.replace(/\.[^.]+$/, "");
            await load(await file.arrayBuffer(), file.name);
        });
        drop?.addEventListener("dragover", () => drop.classList.add("is-over"));
        drop?.addEventListener("dragleave", () => drop.classList.remove("is-over"));
        drop?.addEventListener("drop", () => drop.classList.remove("is-over"));
        root.querySelector("[data-sp-trim-change]")?.addEventListener("click", () => input.click());

        // A saved sound loads when its edit section opens.
        if (root.dataset.src) {
            const details = root.closest("details");
            const fetchSound = async () => {
                if (buffer) return;
                const response = await fetch(root.dataset.src);
                if (response.ok) await load(await response.arrayBuffer(), null);
            };
            if (details) details.addEventListener("toggle", () => details.open ? fetchSound() : stop());
            else fetchSound();
        }

        // Dragging an edge resizes, dragging the middle moves; the part stays within the longest allowed clip.
        let drag = null;
        wave.addEventListener("pointerdown", event => {
            if (!buffer) return;
            const handle = event.target.closest("[data-sp-handle]")?.dataset.spHandle;
            const at = (event.clientX - wave.getBoundingClientRect().left) / wave.clientWidth * buffer.duration;
            if (!handle && !event.target.closest("[data-sp-sel]")) {
                // A click outside the part moves the nearest edge there.
                const which = Math.abs(at - start) < Math.abs(at - end) ? "start" : "end";
                drag = { kind: which, from: at, start, end };
                move(event);
            } else drag = { kind: handle ?? "move", from: at, start, end };
            wave.setPointerCapture(event.pointerId);
            stop();
        });
        wave.addEventListener("pointermove", move);
        wave.addEventListener("pointerup", () => drag = null);
        function move(event) {
            if (!drag || !buffer) return;
            const length = buffer.duration, gap = Math.min(.2, length);
            const at = Math.min(length, Math.max(0, (event.clientX - wave.getBoundingClientRect().left) / wave.clientWidth * length));
            if (drag.kind === "start") { start = Math.min(at, end - gap); if (end - start > max) end = start + max; }
            else if (drag.kind === "end") { end = Math.max(at, start + gap); if (end - start > max) start = end - max; }
            else {
                const size = drag.end - drag.start;
                start = Math.min(length - size, Math.max(0, drag.start + at - drag.from));
                end = start + size;
            }
            show();
        }
        for (const handle of root.querySelectorAll("[data-sp-handle]"))
            handle.addEventListener("keydown", event => {
                if (!buffer || !["ArrowLeft", "ArrowRight"].includes(event.key)) return;
                event.preventDefault();
                const delta = (event.key === "ArrowLeft" ? -1 : 1) * (event.shiftKey ? 1 : .1);
                if (handle.dataset.spHandle === "start") start = Math.max(0, Math.min(end - .2, start + delta));
                else end = Math.min(buffer.duration, Math.max(start + .2, end + delta));
                if (end - start > max) handle.dataset.spHandle === "start" ? end = start + max : start = end - max;
                show();
            });

        play.addEventListener("click", () => {
            if (!buffer) return;
            if (source) { stop(); return; }
            const ctx = context();
            ctx.resume();
            source = ctx.createBufferSource();
            source.buffer = buffer;
            source.connect(ctx.destination);
            const began = ctx.currentTime;
            source.start(0, start, end - start);
            source.onended = stop;
            play.classList.add("is-playing");
            playhead.hidden = false;
            const tick = () => {
                const at = start + ctx.currentTime - began;
                playhead.style.left = (at / buffer.duration * 100) + "%";
                if (source) frame = requestAnimationFrame(tick);
            };
            tick();
        });
        new ResizeObserver(() => draw()).observe(wave);
    }
})();

// Soundpad pictures: shows the chosen picture in the tile.
for (const root of document.querySelectorAll("[data-sp-pic]")) {
    const input = root.querySelector("input[type=file]");
    const thumb = root.querySelector("[data-sp-pic-thumb]");
    const label = root.querySelector("[data-sp-pic-name]");
    input.addEventListener("change", () => {
        const file = input.files?.[0];
        if (!file) return;
        const image = document.createElement("img");
        image.alt = "";
        image.src = URL.createObjectURL(file);
        thumb.replaceChildren(image);
        label.textContent = file.name;
        const remove = root.querySelector("[data-sp-pic-remove]");
        if (remove) remove.checked = false;
        root.classList.remove("is-removed");
    });
    root.querySelector("[data-sp-pic-remove]")?.addEventListener("change", event => root.classList.toggle("is-removed", event.target.checked));
}

// Soundpad emoji: a menu of the server's emoji (with pictures) and popular emoji; typing or pasting still works.
(() => {
    const popular = [0x1F602, 0x1F923, 0x1F62D, 0x1F631, 0x1F525, 0x1F4AF, 0x1F44F, 0x1F389, 0x1F480, 0x1F921, 0x1F608, 0x1F47B, 0x1F648, 0x1F60E,
        0x1F914, 0x1F644, 0x1F634, 0x1F92F, 0x1F973, 0x1F97A, 0x1F622, 0x1F621, 0x1F92C, 0x1F44D, 0x1F44E, 0x1F44B, 0x1F4AA, 0x1F64F, 0x1F440,
        0x1F4A9, 0x1F4A5, 0x1F4A8, 0x1F4A4, 0x1F3B5, 0x1F3B6, 0x1F3BA, 0x1F941, 0x1F514, 0x1F4E3, 0x1F6A8, 0x1F3C6, 0x1F3AE, 0x1F52B, 0x1F4A3,
        0x1F680, 0x1F984, 0x1F438, 0x1F436, 0x1F431, 0x1F414, 0x1F40D, 0x1F95A, 0x1F37A, 0x1F355, 0x1F346, 0x1F351, 0x1F4B0, 0x1F48E, 0x1F451,
        0x1F31F, 0x26A1, 0x2764, 0x1F494, 0x1F3AF, 0x23F0, 0x274C, 0x2705, 0x2753, 0x203C].map(code => String.fromCodePoint(code));
    const pattern = /^<(a?):(\w+):(\d+)>$/;
    const picture = code => { const m = pattern.exec(code); return m ? `https://cdn.discordapp.com/emojis/${m[3]}.${m[1] ? "gif" : "webp"}?size=48` : null; };
    let open = null;
    const close = () => { if (!open) return; open.pop.hidden = true; open.button.setAttribute("aria-expanded", "false"); open = null; };
    document.addEventListener("pointerdown", event => { if (open && !open.root.contains(event.target)) close(); });
    document.addEventListener("keydown", event => { if (event.key === "Escape" && open) { const button = open.button; close(); button.focus(); } });

    for (const root of document.querySelectorAll("[data-sp-emoji]")) {
        const emotes = JSON.parse(root.querySelector("[data-sp-emotes]")?.textContent || "[]");
        const input = root.querySelector("[data-sp-emoji-input]");
        const now = root.querySelector("[data-sp-emoji-now]");
        const button = root.querySelector("[data-sp-emoji-open]");
        const pop = root.querySelector("[data-sp-emoji-pop]");
        const search = root.querySelector("[data-sp-emoji-search]");
        const list = root.querySelector("[data-sp-emoji-list]");
        const blank = now.innerHTML;

        function preview() {
            const value = input.value.trim();
            const url = emotes.find(emote => emote.c === value)?.u ?? picture(value);
            if (!value) now.innerHTML = blank;
            else if (url) { const image = document.createElement("img"); image.alt = ""; image.src = url; now.replaceChildren(image); }
            else now.textContent = value;
        }
        function pick(value) { input.value = value; preview(); close(); input.dispatchEvent(new Event("change", { bubbles: true })); button.focus(); }
        function section(title, items) {
            if (!items.length) return;
            const head = document.createElement("h4");
            head.textContent = title;
            const grid = document.createElement("div");
            grid.className = "hm-sp__emo-grid";
            for (const item of items) {
                const choice = document.createElement("button");
                choice.type = "button";
                choice.title = item.title;
                if (item.url) { const image = document.createElement("img"); image.alt = item.title; image.src = item.url; image.loading = "lazy"; choice.append(image); }
                else choice.textContent = item.value;
                choice.addEventListener("click", () => pick(item.value));
                grid.append(choice);
            }
            list.append(head, grid);
        }
        function render() {
            const text = search.value.trim().toLowerCase().replace(/:/g, "");
            list.replaceChildren();
            const none = document.createElement("button");
            none.type = "button";
            none.className = "hm-sp__emo-none";
            none.textContent = root.dataset.tNone;
            none.addEventListener("click", () => pick(""));
            list.append(none);
            section(root.dataset.tServer, emotes.filter(emote => !text || emote.n.toLowerCase().includes(text))
                .map(emote => ({ value: emote.c, title: ":" + emote.n + ":", url: emote.u })));
            if (!text) section(root.dataset.tCommon, popular.map(value => ({ value, title: value })));
            if (list.children.length === 1 && text) {
                const empty = document.createElement("p");
                empty.className = "hm-help";
                empty.textContent = root.dataset.tEmpty;
                list.append(empty);
            }
        }
        button.addEventListener("click", () => {
            if (open?.root === root) { close(); return; }
            close();
            search.value = "";
            render();
            pop.hidden = false;
            button.setAttribute("aria-expanded", "true");
            open = { root, pop, button };
            search.focus();
        });
        search.addEventListener("input", render);
        search.addEventListener("keydown", event => { if (event.key === "Enter") { event.preventDefault(); list.querySelector(".hm-sp__emo-grid button")?.click(); } });
        input.addEventListener("input", preview);
        preview();
    }
})();

// A server emoji that was deleted can't load: the tile falls back to the speaker icon.
document.addEventListener("error", event => { if (event.target instanceof HTMLImageElement && event.target.matches("[data-sp-emote]")) event.target.remove(); }, true);
