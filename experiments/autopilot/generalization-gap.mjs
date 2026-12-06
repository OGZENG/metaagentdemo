// Generalization gap between development and held-out cases.
//
// For every candidate that was measured on the held-out suite during a search
// (the trials on the Pareto frontier), prints the change of its development and
// held-out pass rate relative to the baseline of the same search, and the gap
// between both. Also reports the gap per search round.
//
// Usage: node generalization-gap.mjs <resultsDir> [outFile.dat]
import fs from 'node:fs'
import path from 'node:path'

const [dir, out] = process.argv.slice(2)
if (!dir) {
    console.error('usage: node generalization-gap.mjs <resultsDir> [outFile.dat]')
    process.exit(1)
}

const rows = []
for (const goal of fs.readdirSync(dir)) {
    const goalDir = path.join(dir, goal)
    if (!fs.statSync(goalDir).isDirectory()) continue
    for (const file of fs.readdirSync(goalDir).filter((f) => f.startsWith('search-') && f.endsWith('.json'))) {
        const search = JSON.parse(fs.readFileSync(path.join(goalDir, file), 'utf8'))
        const base = search.trials.find((t) => t.id === 'baseline')
        if (!base?.summary || !base?.testSummary) continue
        for (const t of search.trials) {
            if (t.id === 'baseline' || !t.summary || !t.testSummary) continue
            const dDev = t.summary.passRate - base.summary.passRate
            const dTest = t.testSummary.passRate - base.testSummary.passRate
            rows.push({
                goal,
                strategy: search.strategy,
                round: t.round,
                selected: t.id === search.selectedTrialId,
                dDev,
                dTest,
                gap: dDev - dTest
            })
        }
    }
}

const mean = (xs) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : NaN)
const f = (x) => x.toFixed(3)

console.log(`candidates with held-out measurement: ${rows.length}`)
console.log(`mean d_dev ${f(mean(rows.map((r) => r.dDev)))}  mean d_test ${f(mean(rows.map((r) => r.dTest)))}  mean gap ${f(mean(rows.map((r) => r.gap)))}`)
for (const round of [1, 2]) {
    const rs = rows.filter((r) => r.round === round)
    console.log(`round ${round}: n=${rs.length} d_dev ${f(mean(rs.map((r) => r.dDev)))} d_test ${f(mean(rs.map((r) => r.dTest)))} gap ${f(mean(rs.map((r) => r.gap)))}`)
}
const better = rows.filter((r) => r.dDev > 0)
console.log(`dev-improving candidates: ${better.length}, of which held-out also improved: ${better.filter((r) => r.dTest > 0).length}, held-out worse: ${better.filter((r) => r.dTest < 0).length}`)
const bins = new Map()
for (const r of rows) {
    const k = Math.round(r.dDev * 12) / 12
    if (!bins.has(k)) bins.set(k, [])
    bins.get(k).push(r.dTest)
}
console.log('binned by d_dev (1/12 steps): d_dev n mean_d_test')
for (const k of [...bins.keys()].sort((a, b) => a - b)) console.log(`  ${f(k)} ${bins.get(k).length} ${f(mean(bins.get(k)))}`)

if (out) {
    const lines = ['ddev dtest round selected strategy goal']
    for (const r of rows) lines.push(`${f(r.dDev)} ${f(r.dTest)} ${r.round} ${r.selected ? 1 : 0} ${r.strategy} ${r.goal}`)
    fs.writeFileSync(out, lines.join('\n') + '\n')
    const binLines = ['ddev n dtest']
    for (const k of [...bins.keys()].sort((a, b) => a - b)) binLines.push(`${f(k)} ${bins.get(k).length} ${f(mean(bins.get(k)))}`)
    const binOut = out.replace(/\.dat$/, '_bins.dat')
    fs.writeFileSync(binOut, binLines.join('\n') + '\n')
    console.log(`wrote ${out} and ${binOut}`)
}
