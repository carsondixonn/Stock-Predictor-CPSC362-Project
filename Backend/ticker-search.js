// Ticker autocomplete. Usage: attachTickerSearch(inputElement)
// Asks the backend's /search route (Yahoo Finance) while the user types and shows
// matching company names. If the backend can't be reached (or you are opening the
// page straight from disk), it falls back to a short built-in list of popular stocks.

(function () {
    const POPULAR = [
        ["AAPL", "Apple Inc."], ["MSFT", "Microsoft Corp."], ["GOOGL", "Alphabet Inc."],
        ["AMZN", "Amazon.com, Inc."], ["NVDA", "NVIDIA Corp."], ["TSLA", "Tesla, Inc."],
        ["META", "Meta Platforms, Inc."], ["NFLX", "Netflix, Inc."], ["AMD", "Advanced Micro Devices"],
        ["INTC", "Intel Corp."], ["ORCL", "Oracle Corp."], ["CRM", "Salesforce, Inc."],
        ["ADBE", "Adobe Inc."], ["PYPL", "PayPal Holdings"], ["UBER", "Uber Technologies"],
        ["DIS", "Walt Disney Co."], ["NKE", "Nike, Inc."], ["SBUX", "Starbucks Corp."],
        ["MCD", "McDonald's Corp."], ["KO", "Coca-Cola Co."], ["PEP", "PepsiCo, Inc."],
        ["WMT", "Walmart Inc."], ["COST", "Costco Wholesale"], ["TGT", "Target Corp."],
        ["HD", "Home Depot"], ["JPM", "JPMorgan Chase & Co."], ["BAC", "Bank of America"],
        ["GS", "Goldman Sachs Group"], ["V", "Visa Inc."], ["MA", "Mastercard Inc."],
        ["BRK-B", "Berkshire Hathaway B"], ["JNJ", "Johnson & Johnson"], ["PFE", "Pfizer Inc."],
        ["XOM", "Exxon Mobil Corp."], ["CVX", "Chevron Corp."], ["BA", "Boeing Co."],
        ["F", "Ford Motor Co."], ["GM", "General Motors"], ["T", "AT&T Inc."],
        ["SPY", "SPDR S&P 500 ETF"], ["QQQ", "Invesco QQQ Trust"], ["VOO", "Vanguard S&P 500 ETF"]
    ];

    function localSearch(q) {
        const s = q.toLowerCase();
        return POPULAR
            .filter(([sym, name]) => sym.toLowerCase().startsWith(s) || name.toLowerCase().includes(s))
            .slice(0, 8)
            .map(([symbol, name]) => ({ symbol, name, exchange: "" }));
    }

    async function remoteSearch(q, signal) {
        const res = await fetch(`/search?q=${encodeURIComponent(q)}`, { signal });
        if (!res.ok) throw new Error("search failed");
        return (await res.json()).results;
    }

    window.attachTickerSearch = function (input) {
        if (!input) return;
        const parent = input.parentElement;
        if (getComputedStyle(parent).position === "static") parent.style.position = "relative";

        const list = document.createElement("ul");
        list.className = "ts-list";
        list.id = "ts-list-" + (input.id || Math.random().toString(36).slice(2));
        list.setAttribute("role", "listbox");
        list.hidden = true;
        input.after(list);

        input.setAttribute("autocomplete", "off");
        input.setAttribute("role", "combobox");
        input.setAttribute("aria-autocomplete", "list");
        input.setAttribute("aria-expanded", "false");
        input.setAttribute("aria-controls", list.id);

        let items = [];
        let active = -1;
        let timer = null;
        let controller = null;
        let requestId = 0;

        function close() {
            list.hidden = true;
            input.setAttribute("aria-expanded", "false");
            input.removeAttribute("aria-activedescendant");
            active = -1;
        }

        function setActive(i) {
            active = i;
            [...list.children].forEach((li, idx) => li.setAttribute("aria-selected", String(idx === i)));
            if (i >= 0) {
                input.setAttribute("aria-activedescendant", list.children[i].id);
                list.children[i].scrollIntoView({ block: "nearest" });
            } else {
                input.removeAttribute("aria-activedescendant");
            }
        }

        function choose(i) {
            input.value = items[i].symbol;
            close();
            input.focus();
        }

        function show(results, message) {
            items = results;
            list.textContent = "";
            if (!results.length) {
                if (!message) return close();
                const li = document.createElement("li");
                li.className = "ts-empty";
                li.textContent = message;
                list.append(li);
            }
            results.forEach((r, i) => {
                const li = document.createElement("li");
                li.id = `${list.id}-${i}`;
                li.setAttribute("role", "option");
                li.setAttribute("aria-selected", "false");
                const sym = document.createElement("strong");
                sym.textContent = r.symbol;
                const name = document.createElement("span");
                name.textContent = r.exchange ? `${r.name} · ${r.exchange}` : r.name;
                li.append(sym, name);
                // mousedown (not click) so the input doesn't lose focus first
                li.addEventListener("mousedown", (e) => { e.preventDefault(); choose(i); });
                list.append(li);
            });
            // line the list up under the input
            list.style.left = input.offsetLeft + "px";
            list.style.top = (input.offsetTop + input.offsetHeight + 4) + "px";
            list.style.width = Math.max(input.offsetWidth, 260) + "px";
            list.hidden = false;
            input.setAttribute("aria-expanded", "true");
            active = -1;
        }

        async function lookup(q) {
            const id = ++requestId;
            if (controller) controller.abort();
            controller = new AbortController();
            let results;
            try {
                results = await remoteSearch(q, controller.signal);
            } catch (err) {
                if (err.name === "AbortError") return;
                results = localSearch(q);       // backend unreachable: use the built-in list
            }
            if (id !== requestId) return;       // a newer search already started
            show(results, `No matches for "${q}"`);
        }

        input.addEventListener("input", () => {
            clearTimeout(timer);
            const q = input.value.trim();
            if (q.length < 1) { requestId++; return close(); }
            timer = setTimeout(() => lookup(q), 200);
        });

        // Capture phase on the parent so Enter on a highlighted match picks it
        // instead of also triggering the page's own Enter handler (e.g. "Add stock").
        parent.addEventListener("keydown", (e) => {
            if (e.target !== input || list.hidden) return;
            if (e.key === "ArrowDown" || e.key === "ArrowUp") {
                if (!items.length) return;
                e.preventDefault();
                const n = items.length;
                setActive(e.key === "ArrowDown" ? (active + 1) % n : (active - 1 + n) % n);
            } else if (e.key === "Enter" && active >= 0) {
                e.preventDefault();
                e.stopPropagation();
                choose(active);
            } else if (e.key === "Escape") {
                e.stopPropagation();   // don't also close an open drawer/dialog
                close();
            }
        }, true);

        input.addEventListener("blur", () => setTimeout(close, 100));
        input.addEventListener("focus", () => { if (items.length && input.value.trim()) list.hidden = false; });
    };
})();
