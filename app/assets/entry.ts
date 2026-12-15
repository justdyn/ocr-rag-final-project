import { run } from 'remix/component'

const runtime = run({
  async loadModule(moduleUrl, exportName) {
    let mod = await import(moduleUrl)
    return mod[exportName]
  },
})

function dismissSplash() {
  document.getElementById('tensho-boot')?.removeAttribute('data-await-hydration')
}

void runtime.ready().then(dismissSplash, dismissSplash)
