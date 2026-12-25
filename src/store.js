// A script and its audio are stored together so that a restored selection always has its take.
let db
// Older projects only have an edit timestamp. Read it until their next save.
const version = (row) => row?.revision ?? row?.edited
const revisions = new Map()
export class StaleProject extends Error {}
export async function load() {
  db = await new Promise((resolve, reject) => {
    const open = indexedDB.open('cuefold-studio-1', 1)
    open.onupgradeneeded = () => open.result.createObjectStore('projects', { keyPath: 'id' })
    open.onerror = () => reject(open.error)
    open.onsuccess = () => resolve(open.result)
  })
  const rows = await new Promise((resolve, reject) => {
    const res = db.transaction('projects').objectStore('projects').getAll()
    res.onsuccess = () => resolve(res.result)
    res.onerror = () => reject(res.error)
  })
  for (const row of rows) revisions.set(row.id, version(row))
  return rows.sort((a, b) => b.edited - a.edited)
}
export function save(project, remove = false) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction('projects', 'readwrite')
    const store = tx.objectStore('projects')
    const id = project.id
    const revision = crypto.randomUUID()
    let conflict = false
    tx.oncomplete = () => {
      if (conflict) return reject(new StaleProject())
      if (remove) revisions.delete(id)
      else revisions.set(id, revision)
      resolve()
    }
    tx.onabort = () => reject(tx.error)
    // Compare and update within one transaction. Two tabs cannot both win.
    const read = store.get(id)
    read.onsuccess = () => {
      if (version(read.result) !== revisions.get(id)) {
        conflict = true
        return
      }
      if (remove) store.delete(id)
      else store.put({ ...project, revision, edited: Date.now() })
    }
  })
}
