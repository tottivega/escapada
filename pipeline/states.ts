/** Step 6. State outlines, light enough for a backdrop: the smallest islands and wiggles go. */
import { mkdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import mapshaper from 'mapshaper'

const path = (relative: string) => fileURLToPath(new URL(relative, import.meta.url))

mkdirSync(path('../public/data'), { recursive: true })
await mapshaper.runCommands(
  [
    `-i "${path('../data/raw/states.json')}"`,
    '-filter-fields cve_ent,nomgeo',
    '-rename-fields id=cve_ent,name=nomgeo',
    // One island at a time, because keep-shapes only looks after whole shapes: Isla Mujeres is a sliver
    // next to its state.
    '-filter-islands min-area=2km2',
    '-explode',
    '-simplify weighted 1.2% keep-shapes',
    '-clean',
    '-dissolve id copy-fields=name',
    `-o "${path('../public/data/states.json')}" precision=0.0001 force`,
  ].join(' '),
)
