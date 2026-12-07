export type Pos = { lat: number; lng: number };

// Ambil lokasi driver (opsional). Jika ditolak/timeout, kembalikan null dan proses tetap lanjut.
export function getPosition(timeoutMs = 6000): Promise<Pos | null> {
  return new Promise((resolve) => {
    if (typeof navigator === "undefined" || !navigator.geolocation) return resolve(null);
    navigator.geolocation.getCurrentPosition(
      (p) => resolve({ lat: p.coords.latitude, lng: p.coords.longitude }),
      () => resolve(null),
      { enableHighAccuracy: true, timeout: timeoutMs, maximumAge: 30000 }
    );
  });
}
