import { cp, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.dirname(fileURLToPath(import.meta.url))
const outputRoot = path.resolve(root, '../build')
const targets = [
  { name: 'chrome', manifest: 'manifest.chrome.json' },
  // 源码里的 manifest.json 是 Firefox 版本，可直接在 about:debugging 载入 extension/ 目录
  { name: 'firefox', manifest: 'manifest.json' },
]

for (const target of targets) {
  const output = path.join(outputRoot, `extension-${target.name}`)
  await rm(output, { recursive: true, force: true })
  await mkdir(output, { recursive: true })
  await cp(path.join(root, 'src'), path.join(output, 'src'), { recursive: true })

  const manifest = JSON.parse(await readFile(path.join(root, target.manifest), 'utf8'))
  await writeFile(
    path.join(output, 'manifest.json'),
    `${JSON.stringify(manifest, null, 2)}\n`,
    'utf8'
  )
}

console.log('Extension builds:')
for (const target of targets) {
  console.log(`  build/extension-${target.name}/manifest.json`)
}
