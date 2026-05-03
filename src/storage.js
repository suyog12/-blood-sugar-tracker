const BIN_ID = import.meta.env.VITE_JSONBIN_BIN_ID
const API_KEY = import.meta.env.VITE_JSONBIN_API_KEY

export function isConfigured() {
  return Boolean(BIN_ID && API_KEY)
}

export async function fetchBin() {
  const res = await fetch(`https://api.jsonbin.io/v3/b/${BIN_ID}/latest`, {
    headers: {
      'X-Master-Key': API_KEY,
      'X-Bin-Meta': 'false'
    }
  })
  if (!res.ok) {
    const text = await res.text()
    throw new Error(`Fetch failed (${res.status}): ${text}`)
  }
  const data = await res.json()
  if (data && Array.isArray(data.readings)) return data
  return { readings: [], targetMin: 70, targetMax: 140 }
}

export async function updateBin(payload) {
  const res = await fetch(`https://api.jsonbin.io/v3/b/${BIN_ID}`, {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/json',
      'X-Master-Key': API_KEY
    },
    body: JSON.stringify(payload)
  })
  if (!res.ok) {
    const text = await res.text()
    throw new Error(`Save failed (${res.status}): ${text}`)
  }
  return await res.json()
}
