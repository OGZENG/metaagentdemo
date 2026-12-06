// Best-so-far crew per search round.
//
// For every search, takes the crew a further round would use as its parent
// after round k (best measured crew by pass rate, then quality, then cost, as
// in the search procedure) and reports its development pass rate and, where it
// was measured, its held-out pass rate, both relative to the baseline of the
// search. Held-out results exist only for the baseline and the crews on the
// final Pareto frontier, so the held-out mean per round is over the searches
// whose best-so-far crew was measured.
//
// Usage: node rounds.mjs <resultsDir> [outFile.dat]
import fs from 'node:fs'
import path from 'node:path'

const [dir, out] = process.argv.slice(2)
if (!dir) {
    console.error('usage: node rounds.mjs <resultsDir> [outFile.dat]')
    process.exit(1)
}

const better = (a, b) =>
    a.summary.passRate - b.summary.passRate ||
    a.summary.quality - b.summary.quality ||
    b.summary.averageCost - a.summary.averageCost

const rows = []
for (const goal of fs.readdirSync(dir)) {
    const goalDir = path.join(dir, goal)
    if (!fs.statSync(goalDir).isDirectory()) continue
    for (const file of fs.readdirSync(goalDir).filter((f) => f.startsWith('search-') && f.endsWith('.json'))) {
        const search = JSON.parse(fs.readFileSync(path.join(goalDir, file), 'utf8'))
        const base = search.trials.find((t) => t.id === 'baseline')
        if (!base?.summary) continue
        const rounds = Math.max(0, ...search.trials.map((t) => t.round || 0))
        for (let k = 0; k <= Math.max(2, rounds); k++) {
            const pool = search.trials.filter((t) => (t.round || 0) <= k && t.summary && t.summary.completed > 0)
            const best = pool.reduce((acc, t) => (better(t, acc) > 0 ? t : acc), base)
            rows.push({
                search: `${goal}/${file}`,
                goal,
                strategy: search.strategy,
                round: k,
                dDev: best.summary.passRate - base.summary.passRate,
                dTest: best.testSummary && base.testSummary ? best.testSummary.passRate - base.testSummary.passRate : null
            })
        }
    }
}

const mean = (xs) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : NaN)
const f = (x) => (Number.isFinite(x) ? x.toFixed(3) : 'nan')
const strategies = [...new Set(rows.map((r) => r.strategy))].sort()
// Searches whose best-so-far crew was measured on the held-out cases after
// every round, so that development and held-out means cover the same searches.
const complete = new Set(
    [...new Set(rows.map((r) => r.search))].filter((s) => rows.filter((r) => r.search === s).every((r) => r.dTest !== null))
)
const lines = ['round strategy n ddev ncomplete ddevcomplete dtestcomplete']
for (const s of [...strategies, 'all']) {
    for (let k = 0; k <= 2; k++) {
        const rs = rows.filter((r) => r.round === k && (s === 'all' || r.strategy === s))
        const cs = rs.filter((r) => complete.has(r.search))
        lines.push(
            `${k} ${s} ${rs.length} ${f(mean(rs.map((r) => r.dDev)))} ${cs.length} ${f(mean(cs.map((r) => r.dDev)))} ${f(mean(cs.map((r) => r.dTest)))}`
        )
    }
}
const missing = [...new Set(rows.filter((r) => !complete.has(r.search)).map((r) => r.goal))]
console.log(`searches without held-out measurement in some round: ${new Set(rows.map((r) => r.search)).size - complete.size}, goals: ${missing.join(', ')}`)
console.log(lines.join('\n'))
if (out) {
    // pgfplots reads the pooled rows only; the per-strategy rows are printed above.
    const pooled = lines.filter((line, i) => i === 0 || line.split(' ')[1] === 'all')
    fs.writeFileSync(out, pooled.join('\n') + '\n')
    console.log(`wrote ${out}`)
}
