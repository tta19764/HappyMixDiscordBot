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
