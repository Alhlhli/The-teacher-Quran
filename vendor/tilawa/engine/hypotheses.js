export class Hypotheses {
    list = [];
    k;
    resolveAfter;
    minLeadShare;
    dropAfter;
    constructor(o = {}) {
        this.k = o.k ?? 3;
        this.resolveAfter = o.resolveAfter ?? 2;
        this.minLeadShare = o.minLeadShare ?? 0.5;
        this.dropAfter = o.dropAfter ?? 2;
    }
    get retained() {
        return this.list;
    }
    reset() {
        this.list = [];
    }
    /**
     * One assessment: `pool` ranked best (lowest score) first, distinct locations. Returns whether the leader resolved
     * the ambiguity given the commit margin `required`.
     */
    update(pool, required) {
        const top = pool.slice(0, this.k);
        const seen = new Set();
        for (const c of top) {
            const h = this.list.find((x) => !seen.has(x) && x.firstWord <= c.lastWord && c.firstWord <= x.lastWord);
            if (h) {
                h.extended = c.lastWord > h.lastWord;
                h.firstWord = c.firstWord;
                h.lastWord = c.lastWord;
                h.score = c.score;
                h.missed = 0;
                seen.add(h);
            }
            else {
                const n = { ...c, led: 0, leads: [], missed: 0, extended: true };
                this.list.push(n);
                seen.add(n);
            }
        }
        for (const h of this.list)
            if (!seen.has(h))
                (h.missed++, (h.extended = false));
        // Listed hypotheses rank first: an unlisted one's score is stale, it no longer fits.
        this.list = this.list.filter((h) => h.missed < this.dropAfter).sort((a, b) => Number(a.missed > 0) - Number(b.missed > 0) || a.score - b.score).slice(0, this.k);
        const [leader, runner] = this.list;
        if (!leader || leader.missed)
            return { resolved: false };
        const lead = runner && !runner.missed ? runner.score - leader.score : Infinity;
        for (const h of this.list)
            if (h !== leader)
                (h.led = 0, (h.leads = []));
        if (lead > 0) {
            leader.led++;
            leader.leads.push(lead);
        }
        else
            (leader.led = 0, (leader.leads = []));
        const steady = leader.leads.every((v, i) => i === 0 || v >= leader.leads[i - 1]);
        const resolved = !!runner && leader.led >= this.resolveAfter && steady && lead >= this.minLeadShare * required && leader.extended && !runner.extended;
        return { resolved };
    }
}
