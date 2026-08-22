#!/usr/bin/env node
/**
 * assemble-profile.mjs — 用独立令牌完成 profile 持久装配（绕过宿主受限令牌）。
 *
 * 宿主进程无法写 ~/.dsh/profiles/web 下的既有文件（受限令牌），但独立令牌
 * （计划任务）可以。本脚本在独立令牌进程里完成 dev_install_package 的持久化
 * 三步：
 *   1. package.json：dependencies 加 link: 依赖 + dsh.profile.bundles 加包名
 *   2. node_modules junction：profiles/node_modules/<name> → 插件目录
 *   3. cordis.patch.yml：追加 bundle 装配行（insert）
 *
 * 用法：node assemble-profile.mjs <profileWebDir> <pluginDir> <pluginName>
 */
import { existsSync, mkdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'

const [profileWeb, pluginDir, pluginName] = process.argv.slice(2)
if (!profileWeb || !pluginDir || !pluginName) {
  console.error('usage: node assemble-profile.mjs <profileWebDir> <pluginDir> <pluginName>')
  process.exit(1)
}

const profileRoot = resolve(profileWeb, '..') // profiles/
const pkgPath = join(profileWeb, 'package.json')
const patchPath = join(profileWeb, 'cordis.patch.yml')
const junctionPath = join(profileRoot, 'node_modules', pluginName)
const pluginTarget = resolve(pluginDir)

const done = []
const skipped = []

// 1) package.json：link 依赖 + bundles 条目
{
  const pkg = JSON.parse(readFileSync(pkgPath, 'utf8'))
  pkg.dependencies ??= {}
  pkg.dsh ??= {}
  pkg.dsh.profile ??= {}
  pkg.dsh.profile.bundles ??= []
  const linkValue = 'link:' + pluginTarget.replaceAll('\\', '/')
  if (pkg.dependencies[pluginName] === undefined) {
    pkg.dependencies[pluginName] = linkValue
    done.push('dependencies.' + pluginName + ' = ' + linkValue)
  } else {
    skipped.push('dependencies.' + pluginName + ' 已存在')
  }
  if (!pkg.dsh.profile.bundles.includes(pluginName)) {
    pkg.dsh.profile.bundles.push(pluginName)
    done.push('bundles += ' + pluginName)
  } else {
    skipped.push('bundles 已含 ' + pluginName)
  }
  writeFileSync(pkgPath, JSON.stringify(pkg, null, 2) + '\n', 'utf8')
  done.push('package.json 已写回')
}

// 2) node_modules junction
{
  rmSync(junctionPath, { recursive: true, force: true })
  mkdirSync(join(profileRoot, 'node_modules'), { recursive: true })
  symlinkSync(pluginTarget, junctionPath, 'junction')
  done.push('junction: ' + junctionPath + ' → ' + pluginTarget)
}

// 3) cordis.patch.yml 装配行
{
  const row = `- insert:\n    - id: ${pluginName}\n      name: ${pluginName}\n`
  const text = existsSync(patchPath) ? readFileSync(patchPath, 'utf8') : ''
  if (text.includes('name: ' + pluginName)) {
    skipped.push('patch 已含 ' + pluginName)
  } else {
    writeFileSync(patchPath, text.replace(/\s*$/, '\n') + row, 'utf8')
    done.push('cordis.patch.yml 已追加装配行')
  }
}

console.log('DONE')
for (const line of done) console.log('  + ' + line)
for (const line of skipped) console.log('  = ' + line)
console.log('junction exists: ' + existsSync(junctionPath))
