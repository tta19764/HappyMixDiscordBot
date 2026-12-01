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

// Map shapes are polygons whose points are parts of the picture (0–1), saved as "x,y x,y …" with dots.
const shapeParse = text => {
    const points = (text || "").trim().split(/\s+/).map(pair => pair.split(",").map(Number))
        .filter(pair => pair.length === 2 && pair.every(Number.isFinite)).map(([x, y]) => ({ x, y }));
    return points.length >= 3 ? points : null;
};
const shapeRound = value => Math.round(Math.min(1, Math.max(0, value)) * 10000) / 10000;
const shapeText = points => points.map(point => `${shapeRound(point.x)},${shapeRound(point.y)}`).join(" ");
const shapeSvg = points => points.map(point => `${point.x * 100},${point.y * 100}`).join(" ");
const shapeCenter = points => ({
    x: points.reduce((sum, point) => sum + point.x, 0) / points.length,
    y: points.reduce((sum, point) => sum + point.y, 0) / points.length
});
const shapeArea = points => Math.abs(points.reduce((sum, point, index) => {
    const next = points[(index + 1) % points.length];
    return sum + point.x * next.y - next.x * point.y;
}, 0)) / 2;
const shapeHas = (points, x, y) => {
    let inside = false;
    for (let i = 0, j = points.length - 1; i < points.length; j = i++)
        if ((points[i].y > y) !== (points[j].y > y)
            && x < (points[j].x - points[i].x) * (y - points[i].y) / (points[j].y - points[i].y) + points[i].x)
            inside = !inside;
    return inside;
};
// The smallest shape holding the point, so a small spot inside a big one can still be picked.
const shapeAt = (shapes, x, y) => shapes.filter(shape => shapeHas(shape.points, x, y))
    .sort((a, b) => shapeArea(a.points) - shapeArea(b.points))[0] ?? null;
const mapPoint = (map, event) => {
    const box = map.getBoundingClientRect();
    return {
        x: Math.min(1, Math.max(0, (event.clientX - box.left) / box.width)),
        y: Math.min(1, Math.max(0, (event.clientY - box.top) / box.height))
    };
};
const placeAt = (element, point) => {
    element.style.left = point.x * 100 + "%";
    element.style.top = point.y * 100 + "%";
};
const setLine = (line, from, to) => {
    line.setAttribute("x1", from.x * 100); line.setAttribute("y1", from.y * 100);
    line.setAttribute("x2", to.x * 100); line.setAttribute("y2", to.y * 100);
};

// Positions tab: open a position, tap the map to add dots (or drag for a rectangle); tap a shape to open its position.
for (const editor of document.querySelectorAll("[data-peditor]")) {
    const map = editor.querySelector("[data-pmap]");
    const rows = [...editor.querySelectorAll("[data-posrow]")];
    const shapes = [...editor.querySelectorAll("[data-pos-shape]")].map(element => ({ name: element.dataset.posShape, points: shapeParse(element.dataset.shape), element }))
        .filter(shape => shape.points);
    let active = null, points = [];
    const draftShape = map?.querySelector("[data-draft-shape]");
    const draftLine = map?.querySelector("[data-draft-line]");
    const dots = map?.querySelector("[data-draft-dots]");
    const input = row => row.querySelector("[data-pos-shape-input]");
    const render = () => {
        if (!map) return;
        draftShape.toggleAttribute("hidden", points.length < 3);
        draftLine.toggleAttribute("hidden", points.length < 2 || points.length >= 3);
        draftShape.setAttribute("points", shapeSvg(points));
        draftLine.setAttribute("points", shapeSvg(points));
        dots.replaceChildren(...points.map((point, index) => {
            const dot = document.createElement("span");
            dot.className = "hm-umap__dot" + (index === 0 ? " is-first" : "");
            placeAt(dot, point);
            return dot;
        }));
        for (const shape of shapes) shape.element.classList.toggle("is-editing", shape.name === active?.dataset.posName);
        for (const tag of editor.querySelectorAll("[data-pos-tag]")) tag.classList.toggle("is-editing", tag.dataset.posTag === active?.dataset.posName);
    };
    const save = () => {
        if (!active) return;
        input(active).value = points.length >= 3 ? shapeText(points) : "";
        const state = active.querySelector("[data-pos-state]");
        state.textContent = points.length >= 3 ? state.dataset.has : points.length ? state.dataset.few : state.dataset.none;
    };
    const open = row => {
        active = row;
        points = shapeParse(input(row).value) ?? [];
        render();
    };
    for (const row of rows) {
        row.addEventListener("toggle", () => {
            if (row.open) {
                rows.filter(other => other !== row && other.open).forEach(other => other.open = false);
                open(row);
            } else if (active === row) { active = null; points = []; render(); }
        });
        row.querySelector("[data-pos-undo]")?.addEventListener("click", () => { if (active !== row) open(row); points.pop(); render(); save(); });
        row.querySelector("[data-pos-clear]")?.addEventListener("click", () => { if (active !== row) open(row); points = []; render(); save(); });
    }
    if (map) {
        map.addEventListener("pointerdown", event => {
            if (event.button !== 0) return;
            const start = mapPoint(map, event), startX = event.clientX, startY = event.clientY;
            let dragging = false;
            map.setPointerCapture(event.pointerId);
            event.preventDefault();
            const ensureRow = () => {
                if (active) return;
                const row = rows.find(item => item.id === "pos-new");
                row.open = true;
                open(row);
            };
            const move = moveEvent => {
                if (!dragging && Math.hypot(moveEvent.clientX - startX, moveEvent.clientY - startY) < 6) return;
                dragging = true;
                ensureRow();
                const end = mapPoint(map, moveEvent);
                points = [start, { x: end.x, y: start.y }, end, { x: start.x, y: end.y }];
                render();
            };
            const up = () => {
                map.removeEventListener("pointermove", move);
                map.removeEventListener("pointerup", up);
                map.removeEventListener("pointercancel", up);
                if (dragging) { save(); return; }
                // A tap with no position open opens the position under it; otherwise it adds a dot.
                if (!active) {
                    const hit = shapeAt(shapes, start.x, start.y);
                    const row = hit && rows.find(item => item.dataset.posName === hit.name);
                    if (row) { row.open = true; row.scrollIntoView({ behavior: "smooth", block: "nearest" }); return; }
                    ensureRow();
                }
                if (points.length >= 64) return;
                points.push(start);
                render();
                save();
            };
            map.addEventListener("pointermove", move);
            map.addEventListener("pointerup", up);
            map.addEventListener("pointercancel", up);
        });
    }
    editor.querySelector("[data-pos-search]")?.addEventListener("input", event => {
        const query = event.target.value.trim().toLowerCase();
        for (const row of rows.filter(row => row.dataset.posSearchText))
            row.hidden = !!query && !row.dataset.posSearchText.includes(query);
    });
    const target = decodeURIComponent(location.hash.slice(1));
    const opened = rows.find(row => row.id === target);
    if (opened) { opened.open = true; open(opened); }
}

// Lineups tab: side and grenade filters, landing spots (shapes and chips) with counts, and the throw drawn on the map.
for (const view of document.querySelectorAll("[data-uview]")) {
    const cards = [...view.querySelectorAll("[data-uview-card]")];
    const chips = [...view.querySelectorAll("[data-uview-spot]")];
    const polys = [...view.querySelectorAll("[data-uview-poly]")];
    const from = view.querySelector("[data-uview-from]");
    const arrow = view.querySelector("[data-uview-arrow]");
    const state = { side: view.dataset.side || "", kind: view.dataset.kind || "", spot: "" };
    const same = (a, b) => a.toLowerCase() === b.toLowerCase();
    const hideThrow = () => { from?.setAttribute("hidden", ""); arrow?.setAttribute("hidden", ""); };
    const apply = () => {
        const counts = new Map();
        let shown = 0;
        for (const card of cards) {
            const fits = (!state.side || card.dataset.side === state.side) && (!state.kind || card.dataset.kind === state.kind);
            const key = card.dataset.landing.toLowerCase();
            if (fits) counts.set(key, (counts.get(key) ?? 0) + 1);
            card.hidden = !fits || (!!state.spot && !same(card.dataset.landing, state.spot));
            if (!card.hidden) shown++;
        }
        for (const chip of chips) {
            const count = counts.get(chip.dataset.uviewSpot.toLowerCase()) ?? 0;
            chip.hidden = count === 0;
            chip.querySelector("[data-uview-count]").textContent = count;
            chip.setAttribute("aria-pressed", String(!!state.spot && same(chip.dataset.uviewSpot, state.spot)));
        }
        for (const poly of polys) {
            poly.toggleAttribute("hidden", !counts.get(poly.dataset.uviewPoly.toLowerCase()));
            poly.classList.toggle("is-picked", !!state.spot && same(poly.dataset.uviewPoly, state.spot));
        }
        view.querySelector("[data-uview-none]").hidden = shown > 0;
        view.querySelector("[data-uview-total]").textContent = shown;
        const picked = view.querySelector("[data-uview-picked]");
        picked.hidden = !state.spot;
        picked.querySelector("[data-uview-picked-name]").textContent =
            chips.find(chip => same(chip.dataset.uviewSpot, state.spot))?.title || state.spot;
        for (const pill of view.querySelectorAll("[data-uview-side]")) pill.setAttribute("aria-pressed", String(pill.dataset.uviewSide === state.side));
        for (const pill of view.querySelectorAll("[data-uview-kind]")) pill.setAttribute("aria-pressed", String(pill.dataset.uviewKind === state.kind));
    };
    const pick = name => { state.spot = state.spot && same(state.spot, name) ? "" : name; hideThrow(); apply(); };
    for (const pill of view.querySelectorAll("[data-uview-side]"))
        pill.addEventListener("click", () => { state.side = pill.dataset.uviewSide; hideThrow(); apply(); });
    for (const pill of view.querySelectorAll("[data-uview-kind]"))
        pill.addEventListener("click", () => { state.kind = pill.dataset.uviewKind; hideThrow(); apply(); });
    for (const chip of chips) chip.addEventListener("click", () => pick(chip.dataset.uviewSpot));
    for (const poly of polys) poly.addEventListener("click", () => pick(poly.dataset.uviewPoly));
    view.querySelector("[data-uview-clear]")?.addEventListener("click", () => { state.spot = ""; hideThrow(); apply(); });
    // On the map: the landing spot is picked and, when the throwing spot has a shape, it's outlined with an arrow to the landing.
    for (const card of cards)
        card.querySelector("[data-uview-show]")?.addEventListener("click", () => {
            state.spot = card.dataset.landing;
            apply();
            const landing = shapeParse(card.dataset.landingArea), start = shapeParse(card.dataset.fromArea);
            if (from && arrow && landing && start) {
                from.setAttribute("points", shapeSvg(start));
                setLine(arrow, shapeCenter(start), shapeCenter(landing));
                from.removeAttribute("hidden"); arrow.removeAttribute("hidden");
            } else hideThrow();
            view.querySelector("[data-umap]")?.scrollIntoView({ behavior: "smooth", block: "nearest" });
        });
    apply();
}

// Lineup forms: tap the map where it lands (or where it's thrown from) and the position whose shape holds the point is chosen.
const umapData = (() => { try { return JSON.parse(document.getElementById("umap-data")?.textContent || "{}"); } catch { return {}; } })();
for (const picker of document.querySelectorAll("[data-upick]")) {
    const form = picker.closest("form");
    const mapSelect = form.querySelector("[data-util-map]");
    const map = picker.querySelector("[data-upick-map]");
    const img = picker.querySelector("[data-upick-img]");
    const group = picker.querySelector("[data-upick-shapes]");
    const arrow = picker.querySelector("[data-upick-arrow]");
    const message = picker.querySelector("[data-upick-msg]");
    const inputs = { landing: form.querySelector("[name=Landing]"), from: form.querySelector("[name=From]") };
    const pins = { landing: picker.querySelector("[data-upick-pin=landing]"), from: picker.querySelector("[data-upick-pin=from]") };
    const marks = { landing: null, from: null };
    let mode = "landing", shapes = [];
    const setMode = next => {
        mode = next;
        picker.querySelectorAll("[data-upick-mode]").forEach(pill => pill.setAttribute("aria-pressed", String(pill.dataset.upickMode === mode)));
    };
    const draw = () => {
        for (const key of ["landing", "from"]) {
            const shape = shapes.find(item => item.name.toLowerCase() === (inputs[key].value || "").trim().toLowerCase());
            const point = marks[key] ?? (shape ? shapeCenter(shape.points) : null);
            pins[key].hidden = !point;
            if (point) placeAt(pins[key], point);
            for (const item of shapes) if (item === shape) item.element.classList.add(key === "landing" ? "is-landing" : "is-from");
        }
        const landing = pins.landing.hidden ? null : marks.landing ?? shapeCenter(shapes.find(item => item.element.classList.contains("is-landing")).points);
        const start = pins.from.hidden ? null : marks.from ?? shapeCenter(shapes.find(item => item.element.classList.contains("is-from")).points);
        arrow.toggleAttribute("hidden", !(landing && start));
        if (landing && start) setLine(arrow, start, landing);
    };
    const redraw = () => { shapes.forEach(item => item.element.classList.remove("is-landing", "is-from")); draw(); };
    const render = () => {
        const data = umapData[mapSelect.value];
        picker.querySelector("[data-upick-noimage]").hidden = !!data?.img;
        map.hidden = !data?.img;
        marks.landing = marks.from = null;
        group.replaceChildren();
        shapes = [];
        if (!data?.img) { redraw(); return; }
        img.src = data.img;
        for (const spot of data.spots) {
            const points = shapeParse(spot.s);
            if (!points) continue;
            const polygon = document.createElementNS("http://www.w3.org/2000/svg", "polygon");
            polygon.setAttribute("class", "hm-umap__shape");
            polygon.setAttribute("points", shapeSvg(points));
            const title = document.createElementNS("http://www.w3.org/2000/svg", "title");
            title.textContent = spot.l;
            polygon.appendChild(title);
            group.appendChild(polygon);
            shapes.push({ name: spot.n, label: spot.l, points, element: polygon });
        }
        redraw();
    };
    picker.querySelectorAll("[data-upick-mode]").forEach(pill => pill.addEventListener("click", () => setMode(pill.dataset.upickMode)));
    map.addEventListener("click", event => {
        const point = mapPoint(map, event);
        const hit = shapeAt(shapes, point.x, point.y);
        if (!hit) {
            message.textContent = message.dataset.miss;
            return;
        }
        inputs[mode].value = hit.name;
        marks[mode] = point;
        message.textContent = `${pins[mode].textContent}: ${hit.label}`;
        redraw();
        if (mode === "landing" && !inputs.from.value) setMode("from");
    });
    for (const key of ["landing", "from"]) inputs[key].addEventListener("change", () => { marks[key] = null; redraw(); });
    mapSelect.addEventListener("change", render);
    render();
}
