// Activity tab: search and sort the tables, and pick members or channels in the cleanup panel.
(() => {
    for (const box of document.querySelectorAll('[data-act-table]')) {
        const body = box.querySelector('tbody');
        const search = box.querySelector('[data-act-search]');
        search?.addEventListener('input', () => {
            const words = search.value.trim().toLowerCase();
            for (const row of body.rows)
                row.hidden = words !== '' && !row.dataset.actRow.includes(words);
        });
        for (const button of box.querySelectorAll('[data-act-sort]')) {
            button.addEventListener('click', () => {
                const column = Number(button.dataset.actSort);
                const numeric = button.dataset.type === 'num';
                const down = button.getAttribute('aria-sort') !== 'descending';
                for (const other of box.querySelectorAll('[data-act-sort]'))
                    other.removeAttribute('aria-sort');
                button.setAttribute('aria-sort', down ? 'descending' : 'ascending');
                const value = row => row.cells[column].dataset.v ?? '';
                const rows = [...body.rows].sort((a, b) => {
                    const order = numeric ? Number(value(a)) - Number(value(b)) : value(a).localeCompare(value(b));
                    return down ? -order : order;
                });
                body.append(...rows);
            });
        }
    }

    for (const form of document.querySelectorAll('[data-act-cleanup]')) {
        const all = form.querySelector('[data-act-all]');
        const boxes = [...form.querySelectorAll('input[name="Ids"]')];
        const submit = form.querySelector('[data-act-submit]');
        const update = () => {
            const count = boxes.filter(box => box.checked).length;
            submit.disabled = count === 0;
            submit.textContent = count === 0 ? submit.dataset.label : `${submit.dataset.label} (${count})`;
            all.checked = count === boxes.length;
            all.indeterminate = count > 0 && count < boxes.length;
        };
        all.addEventListener('change', () => {
            for (const box of boxes)
                box.checked = all.checked;
            update();
        });
        for (const box of boxes)
            box.addEventListener('change', update);
        form.addEventListener('submit', event => {
            const count = boxes.filter(box => box.checked).length;
            if (!confirm(form.dataset.confirmText.replace('{0}', count)))
                event.preventDefault();
        });
        update();
    }
})();
