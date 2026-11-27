const DATABASE = 'foilrace-lab'
const STORE = 'races'
let connection

function open() {
  connection ??= new Promise((resolve, reject) => {
    const request = indexedDB.open(DATABASE, 1)
    request.onupgradeneeded = () => request.result.createObjectStore(STORE, { keyPath: 'id' })
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  }).catch((error) => {
    connection = undefined
    throw error
  })
  return connection
}

async function run(mode, action) {
  const database = await open()
  return new Promise((resolve, reject) => {
    const transaction = database.transaction(STORE, mode)
    const request = action(transaction.objectStore(STORE))
    transaction.oncomplete = () => resolve(request.result)
    transaction.onabort = () => reject(transaction.error)
  })
}

export async function listRaces() {
  const races = await run('readonly', (store) => store.getAll())
  return races.sort((a, b) => b.date - a.date)
}

export const getRace = (id) => run('readonly', (store) => store.get(id))

export const saveRace = (race) => run('readwrite', (store) => store.put(race))

export const deleteRace = (id) => run('readwrite', (store) => store.delete(id))
