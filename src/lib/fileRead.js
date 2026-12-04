// Lecture d'un fichier choisi par l'utilisateur, tolérante aux particularités de Safari / WebKit sur iPhone :
// - `file.text()` / `file.arrayBuffer()` sont absents des versions anciennes : repli sur FileReader ;
// - un fichier iCloud Drive pas encore téléchargé peut échouer à la lecture : message explicite ;
// - le type MIME est souvent vide ou inattendu (« .gpx » n'a pas de type iOS) : seul le contenu fait foi.

export const MAX_FILE_SIZE = 25 * 1024 * 1024

// iPhone, iPad, iPod, y compris iPadOS qui se présente comme un Mac (pas d'écran tactile sur un vrai Mac).
export function isIOS() {
  if (typeof navigator === 'undefined') return false
  return /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
}

// Attribut `accept` du sélecteur de fichiers.
// Sur iOS, « .gpx » n'a pas de type connu : avec une liste d'extensions ou de types, le sélecteur Fichiers grise les
// traces GPX (impossible à choisir). On n'y met donc aucun filtre : la validation se fait ensuite sur le contenu.
export const IMPORT_ACCEPT = '.gpx,.json,.xml,application/gpx+xml,application/json,application/xml,text/xml'
export const importAccept = () => (isIOS() ? undefined : IMPORT_ACCEPT)

// Extensions clairement étrangères : refusées avant toute lecture, avec un message utile.
const FOREIGN = /\.(jpe?g|png|gif|heic|heif|webp|pdf|zip|rar|7z|fit|tcx|kml|kmz|csv|xlsx?|docx?|mp[34]|mov)$/i

export function checkImportFile(file, { max = MAX_FILE_SIZE } = {}) {
  const name = file?.name || 'fichier'
  if (!file || file.size === 0) {
    throw new Error('Fichier vide. S’il est dans iCloud Drive, attendez la fin de son téléchargement puis réessayez.')
  }
  if (file.size > max) {
    throw new Error(`Fichier trop volumineux (${Math.round(max / 1024 / 1024)} Mo maximum, celui-ci fait ${(file.size / 1024 / 1024).toFixed(1)} Mo).`)
  }
  if (FOREIGN.test(name)) {
    const kind = (name.match(/\.([^.]+)$/)?.[1] ?? '').toUpperCase()
    throw new Error(`Format ${kind} non pris en charge : importez une trace au format GPX.`)
  }
}

const READ_ERROR =
  'Fichier illisible. S’il est dans iCloud Drive, attendez la fin de son téléchargement (ou ouvrez-le d’abord dans Fichiers), puis réessayez.'

function readWithReader(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result)
    reader.onerror = () => reject(new Error(READ_ERROR))
    reader.onabort = () => reject(new Error(READ_ERROR))
    reader.readAsArrayBuffer(file)
  })
}

// Octets bruts du fichier.
export async function readFileBuffer(file) {
  if (typeof file.arrayBuffer === 'function') {
    try {
      return await file.arrayBuffer()
    } catch {
      // repli ci-dessous : certaines versions de WebKit échouent ici mais lisent avec FileReader
    }
  }
  return readWithReader(file)
}

// Décodage du texte : UTF-8 par défaut, UTF-16 reconnu par son BOM, encodage déclaré dans le prologue XML sinon.
export function decodeText(buffer) {
  const bytes = new Uint8Array(buffer)
  if (bytes.length >= 2 && bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder('utf-16le').decode(bytes)
  if (bytes.length >= 2 && bytes[0] === 0xfe && bytes[1] === 0xff) return new TextDecoder('utf-16be').decode(bytes)
  const head = new TextDecoder('latin1').decode(bytes.subarray(0, 200))
  const declared = head.match(/<\?xml[^>]*encoding\s*=\s*["']([\w.-]+)["']/i)?.[1]
  if (declared && !/^utf-?8$/i.test(declared)) {
    try {
      return new TextDecoder(declared).decode(bytes)
    } catch {
      // encodage inconnu : on lit en UTF-8
    }
  }
  return new TextDecoder('utf-8').decode(bytes)
}

// Un fichier binaire (photo, archive…) renommé en .gpx : octets nuls dans les premiers kilo-octets.
export function assertTextual(buffer) {
  const bytes = new Uint8Array(buffer, 0, Math.min(buffer.byteLength, 4096))
  const utf16 = bytes.length >= 2 && ((bytes[0] === 0xff && bytes[1] === 0xfe) || (bytes[0] === 0xfe && bytes[1] === 0xff))
  if (!utf16 && bytes.includes(0)) throw new Error('Ce fichier n’est pas un fichier GPX (contenu binaire).')
}

export async function readFileText(file) {
  const buffer = await readFileBuffer(file)
  assertTextual(buffer)
  return decodeText(buffer)
}
