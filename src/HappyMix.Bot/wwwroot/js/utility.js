// CS2 Utility page: the video player dialog, and position suggestions that follow the chosen map.
(() => {
    const player = document.querySelector("[data-util-player]");
    const frame = player?.querySelector("[data-util-frame]");
    for (const button of document.querySelectorAll("[data-util-play]")) {
        button.addEventListener("click", () => {
            if (!player?.showModal) { window.open(button.dataset.utilPlay, "_blank", "noopener"); return; }
            player.querySelector("[data-util-player-title]").textContent = button.dataset.utilTitle ?? "";
            frame.src = button.dataset.utilPlay;
            player.showModal();
        });
    }
    // Closing stops the video: the frame is emptied.
    player?.addEventListener("close", () => { frame.src = "about:blank"; });
    player?.querySelector("[data-util-close]")?.addEventListener("click", () => player.close());
    player?.addEventListener("click", event => { if (event.target === player) player.close(); });

    for (const map of document.querySelectorAll("[data-util-map]")) {
        map.addEventListener("change", () => {
            for (const input of map.form.querySelectorAll("[data-util-pos]")) input.setAttribute("list", "util-pos-" + map.value);
        });
    }
})();

// Map areas are parts of the picture (0–1). These helpers place a box and let a drag on a map draw one.
const umapBox = (element, area) => {
    element.style.left = area.x * 100 + "%";
    element.style.top = area.y * 100 + "%";
    element.style.width = area.w * 100 + "%";
    element.style.height = area.h * 100 + "%";
};
const umapParse = text => {
    const [x, y, w, h] = (text || "").split(",").map(Number);
    return [x, y, w, h].every(Number.isFinite) && w > 0 && h > 0 ? { x, y, w, h } : null;
};
// Calls onDraw(area) after a drag, or onClick(point) for a tap; the draft box follows the pointer while drawing.
const umapDraw = (map, draft, onDraw, onClick) => {
    const at = (event, box) => ({
        x: Math.min(1, Math.max(0, (event.clientX - box.left) / box.width)),
        y: Math.min(1, Math.max(0, (event.clientY - box.top) / box.height))
    });
    map.addEventListener("pointerdown", event => {
        if (event.button !== 0 || event.target.closest("button, a")) return;
        const box = map.getBoundingClientRect();
        const start = at(event, box);
        let area = null;
        map.setPointerCapture(event.pointerId);
        event.preventDefault();
        const move = moveEvent => {
            const point = at(moveEvent, box);
            area = { x: Math.min(start.x, point.x), y: Math.min(start.y, point.y), w: Math.abs(point.x - start.x), h: Math.abs(point.y - start.y) };
            if (area.w > 0.01 || area.h > 0.01) { umapBox(draft, area); draft.hidden = false; }
        };
        const up = () => {
            map.removeEventListener("pointermove", move);
            map.removeEventListener("pointerup", up);
            map.removeEventListener("pointercancel", up);
            if (area && area.w >= 0.01 && area.h >= 0.01) {
                const round = value => Math.round(value * 10000) / 10000;
                onDraw({ x: round(area.x), y: round(area.y), w: round(area.w), h: round(area.h) });
            } else {
                draft.hidden = draft.dataset.keep !== "true";
                onClick?.(start);
            }
        };
        map.addEventListener("pointermove", move);
        map.addEventListener("pointerup", up);
        map.addEventListener("pointercancel", up);
    });
};

// Lineups tab: side and grenade filters, landing spots on the map with counts, and the throw shown on the map.
for (const view of document.querySelectorAll("[data-uview]")) {
    const cards = [...view.querySelectorAll("[data-uview-card]")];
    const spots = [...view.querySelectorAll("[data-uview-spot]")];
    const from = view.querySelector("[data-uview-from]");
    const arrow = view.querySelector("[data-uview-arrow]");
    const state = { side: view.dataset.side || "", kind: view.dataset.kind || "", spot: "" };
    const hideThrow = () => { from?.setAttribute("hidden", ""); arrow?.setAttribute("hidden", ""); };
    const apply = () => {
        const counts = new Map();
        let shown = 0;
        for (const card of cards) {
            const fits = (!state.side || card.dataset.side === state.side) && (!state.kind || card.dataset.kind === state.kind);
            if (fits) counts.set(card.dataset.landing.toLowerCase(), (counts.get(card.dataset.landing.toLowerCase()) ?? 0) + 1);
            card.hidden = !fits || (state.spot && card.dataset.landing.toLowerCase() !== state.spot.toLowerCase());
            if (!card.hidden) shown++;
        }
        for (const spot of spots) {
            const count = counts.get(spot.dataset.uviewSpot.toLowerCase()) ?? 0;
            spot.hidden = count === 0;
            spot.querySelector("[data-uview-count]").textContent = count;
            spot.setAttribute("aria-pressed", String(spot.dataset.uviewSpot.toLowerCase() === state.spot.toLowerCase()));
        }
        view.querySelector("[data-uview-none]").hidden = shown > 0;
        view.querySelector("[data-uview-total]").textContent = shown;
        const picked = view.querySelector("[data-uview-picked]");
        picked.hidden = !state.spot;
        picked.querySelector("[data-uview-picked-name]").textContent =
            spots.find(spot => spot.dataset.uviewSpot === state.spot)?.title || spots.find(spot => spot.dataset.uviewSpot === state.spot)?.textContent.trim() || state.spot;
        for (const [attribute, key] of [["uviewSide", "side"], ["uviewKind", "kind"]])
            for (const pill of view.querySelectorAll(`[data-${attribute === "uviewSide" ? "uview-side" : "uview-kind"}]`))
                pill.setAttribute("aria-pressed", String(pill.dataset[attribute] === state[key]));
    };
    for (const pill of view.querySelectorAll("[data-uview-side]"))
        pill.addEventListener("click", () => { state.side = pill.dataset.uviewSide; hideThrow(); apply(); });
    for (const pill of view.querySelectorAll("[data-uview-kind]"))
        pill.addEventListener("click", () => { state.kind = pill.dataset.uviewKind; hideThrow(); apply(); });
    for (const spot of spots)
        spot.addEventListener("click", () => { state.spot = state.spot === spot.dataset.uviewSpot ? "" : spot.dataset.uviewSpot; hideThrow(); apply(); });
    view.querySelector("[data-uview-clear]")?.addEventListener("click", () => { state.spot = ""; hideThrow(); apply(); });
    // Show on map: the landing spot is picked and, when the throwing spot has an area, an arrow runs from it.
    for (const card of cards)
        card.querySelector("[data-uview-show]")?.addEventListener("click", () => {
            state.spot = card.dataset.landing;
            apply();
            const landing = umapParse(card.dataset.landingArea), start = umapParse(card.dataset.fromArea);
            if (from && arrow && landing && start) {
                from.setAttribute("x", start.x * 100); from.setAttribute("y", start.y * 100);
                from.setAttribute("width", start.w * 100); from.setAttribute("height", start.h * 100);
                arrow.setAttribute("x1", (start.x + start.w / 2) * 100); arrow.setAttribute("y1", (start.y + start.h / 2) * 100);
                arrow.setAttribute("x2", (landing.x + landing.w / 2) * 100); arrow.setAttribute("y2", (landing.y + landing.h / 2) * 100);
                from.removeAttribute("hidden"); arrow.removeAttribute("hidden");
            } else hideThrow();
            view.querySelector("[data-umap]")?.scrollIntoView({ behavior: "smooth", block: "nearest" });
        });
    apply();
}

// Add form: the chosen map's picture; click a spot to use it as the landing, or drag to draw the landing area.
const umapData = (() => { try { return JSON.parse(document.getElementById("umap-data")?.textContent || "{}"); } catch { return {}; } })();
for (const add of document.querySelectorAll("[data-uadd]")) {
    const form = add.closest("form");
    const mapSelect = form.querySelector("[data-util-map]");
    const map = add.querySelector("[data-uadd-map]");
    const img = add.querySelector("[data-uadd-img]");
    const draft = add.querySelector("[data-uadd-draft]");
    const landing = form.querySelector("[name=Landing]");
    const fields = ["x", "y", "w", "h"].map(key => add.querySelector(`[data-uadd-${key}]`));
    const setArea = area => fields.forEach((field, index) => field.value = area ? [area.x, area.y, area.w, area.h][index] : "");
    const render = () => {
        const data = umapData[mapSelect.value];
        map.querySelectorAll("[data-uadd-spot]").forEach(spot => spot.remove());
        setArea(null);
        draft.hidden = true;
        add.querySelector("[data-uadd-noimage]").hidden = !!data?.img;
        map.hidden = !data?.img;
        if (!data?.img) return;
        img.src = data.img;
        for (const spot of data.spots) {
            const button = document.createElement("button");
            button.type = "button";
            button.className = "hm-umap__spot";
            button.dataset.uaddSpot = spot.n;
            button.title = spot.l;
            button.innerHTML = "<span class=\"hm-umap__label\"></span>";
            button.firstChild.textContent = spot.l;
            umapBox(button, { x: spot.a[0], y: spot.a[1], w: spot.a[2], h: spot.a[3] });
            button.addEventListener("click", () => {
                landing.value = spot.n;
                setArea(null);
                draft.hidden = true;
                map.querySelectorAll("[data-uadd-spot]").forEach(other => other.setAttribute("aria-pressed", String(other === button)));
            });
            map.appendChild(button);
        }
    };
    umapDraw(map, draft, area => {
        setArea(area);
        draft.dataset.keep = "true";
        map.querySelectorAll("[data-uadd-spot]").forEach(other => other.setAttribute("aria-pressed", "false"));
        landing.focus();
    });
    mapSelect.addEventListener("change", render);
    render();
}

// Positions tab: open a position, then drag on the map to set its area; tap an area to open its position.
for (const editor of document.querySelectorAll("[data-peditor]")) {
    const map = editor.querySelector("[data-pmap]");
    const draft = editor.querySelector("[data-pos-draft]");
    const rows = [...editor.querySelectorAll("[data-posrow]")];
    let active = null;
    const fieldsOf = row => ["x", "y", "w", "h"].map(key => row.querySelector(`[data-pos-${key}]`));
    const areaOf = row => { const [x, y, w, h] = fieldsOf(row).map(field => parseFloat(field.value)); return umapParse([x, y, w, h].join(",")); };
    const showActive = () => {
        editor.querySelectorAll("[data-pos-rect]").forEach(rect => rect.classList.toggle("is-active", rect.dataset.posRect === active?.dataset.posName));
        if (!draft) return;
        const area = active ? areaOf(active) : null;
        draft.hidden = !area;
        if (area) umapBox(draft, area);
        draft.dataset.keep = String(!!area);
    };
    const setState = row => {
        const state = row.querySelector("[data-pos-state]");
        state.textContent = areaOf(row) ? state.dataset.has : state.dataset.none;
    };
    for (const row of rows) {
        row.addEventListener("toggle", () => {
            if (row.open) {
                rows.filter(other => other !== row && other.open).forEach(other => other.open = false);
                active = row;
            } else if (active === row) active = null;
            showActive();
        });
        row.querySelector("[data-pos-clear]")?.addEventListener("click", () => {
            fieldsOf(row).forEach(field => field.value = "");
            setState(row);
            showActive();
        });
    }
    if (map)
        umapDraw(map, draft, area => {
            active ??= rows.find(row => row.id === "pos-new");
            if (active && !active.open) active.open = true;
            fieldsOf(active).forEach((field, index) => field.value = [area.x, area.y, area.w, area.h][index]);
            setState(active);
            showActive();
            editor.querySelector("[data-pos-hint]")?.classList.add("is-done");
        }, point => {
            const hit = [...editor.querySelectorAll("[data-pos-rect]")].find(rect => {
                const area = { x: parseFloat(rect.style.left) / 100, y: parseFloat(rect.style.top) / 100, w: parseFloat(rect.style.width) / 100, h: parseFloat(rect.style.height) / 100 };
                return point.x >= area.x && point.x <= area.x + area.w && point.y >= area.y && point.y <= area.y + area.h;
            });
            const row = hit && rows.find(item => item.dataset.posName === hit.dataset.posRect);
            if (row) { row.open = true; row.scrollIntoView({ behavior: "smooth", block: "nearest" }); }
        });
    editor.querySelector("[data-pos-search]")?.addEventListener("input", event => {
        const query = event.target.value.trim().toLowerCase();
        for (const row of rows.filter(row => row.dataset.posSearchText))
            row.hidden = !!query && !row.dataset.posSearchText.includes(query);
    });
    const target = decodeURIComponent(location.hash.slice(1));
    rows.find(row => row.id === target)?.setAttribute("open", "");
}
