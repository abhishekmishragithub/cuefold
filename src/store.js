// A script and its audio are stored together so that a restored selection always has its take.
let db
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
  return rows.sort((a, b) => b.edited - a.edited)
}
export function save(project, remove = false) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction('projects', 'readwrite')
    tx.oncomplete = resolve
    tx.onabort = () => reject(tx.error)
    const store = tx.objectStore('projects')
    if (remove) store.delete(project.id)
    else store.put({ ...project, edited: Date.now() })
  })
}
