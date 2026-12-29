/** Picks what the website shows out of the catalog, so visitors do not download all of it: npm run site:build */
import { readFileSync, writeFileSync } from 'node:fs'
import { siteData } from './data.ts'

const text = JSON.stringify(siteData(JSON.parse(readFileSync('worker/catalog.json', 'utf8'))))
writeFileSync('src/site/site.json', `${text}\n`)
console.log(`${Math.round(text.length / 1024)} KB`)
