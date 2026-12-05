import { Platform } from 'react-native';
import { requireOptionalNativeModule } from 'expo-modules-core';

export interface PatientCoords {
  latitude: number;
  longitude: number;
}

export type LocationLookupResult =
  | { ok: true; coords: PatientCoords; source: 'gps' | 'ip' | 'web' }
  | { ok: false; reason: 'denied' | 'unavailable' | 'error'; message: string };

/**
 * Great-circle Haversine distance in kilometers.
 */
export function haversineDistanceKm(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number,
): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

/**
 * Formats a distance in km for compact badge display.
 */
export function formatDistanceKm(km: number): string {
  if (!Number.isFinite(km) || km < 0) return '';
  if (km < 1) {
    const meters = Math.max(50, Math.round((km * 1000) / 50) * 50);
    return `${meters} m`;
  }
  if (km < 10) return `${km.toFixed(1)} km`;
  return `${Math.round(km)} km`;
}

/**
 * Attaches `distance_km` using doctor coordinates when missing and sorts nearest-first.
 */
export function sortDoctorsByLocation<T extends Record<string, any>>(
  doctors: T[],
  coords: PatientCoords,
): (T & { distance_km: number | null })[] {
  const withDist = doctors.map((doc) => {
    const existing = doc?.distance_km;
    if (existing != null && Number.isFinite(Number(existing))) {
      return { ...doc, distance_km: Number(existing) };
    }
    const docLat = doc?.latitude != null ? Number(doc.latitude) : NaN;
    const docLng = doc?.longitude != null ? Number(doc.longitude) : NaN;
    const computed =
      Number.isFinite(docLat) && Number.isFinite(docLng)
        ? Math.round(haversineDistanceKm(coords.latitude, coords.longitude, docLat, docLng) * 10) / 10
        : null;
    return { ...doc, distance_km: computed };
  });

  withDist.sort((a, b) => {
    if (a.distance_km == null && b.distance_km == null) return 0;
    if (a.distance_km == null) return 1;
    if (b.distance_km == null) return -1;
    return a.distance_km - b.distance_km;
  });

  return withDist;
}

async function getIpFallbackLocation(): Promise<LocationLookupResult> {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    const res = await fetch('https://get.geojs.io/v1/ip/geo.json', {
      signal: controller.signal,
    });
    clearTimeout(timer);
    if (!res.ok) {
      return { ok: false, reason: 'unavailable', message: 'Could not detect your location.' };
    }
    const data = await res.json();
    const lat = Number(data?.latitude);
    const lng = Number(data?.longitude);
    if (Number.isFinite(lat) && Number.isFinite(lng)) {
      return {
        ok: true,
        coords: { latitude: lat, longitude: lng },
        source: 'ip',
      };
    }
    return { ok: false, reason: 'unavailable', message: 'Could not detect your location.' };
  } catch {
    return {
      ok: false,
      reason: 'error',
      message: 'Could not get your current location. Please check your internet connection.',
    };
  }
}

/**
 * Safely requests foreground location permission and reads the patient's GPS coordinates.
 * Uses ExpoLocation when compiled into the native binary, and falls back to IP geolocation
 * when running on an older dev build without ExpoLocation.
 */
export async function getPatientLocation(): Promise<LocationLookupResult> {
  if (Platform.OS === 'web' && typeof navigator !== 'undefined' && navigator.geolocation) {
    return new Promise((resolve) => {
      navigator.geolocation.getCurrentPosition(
        (pos) =>
          resolve({
            ok: true,
            coords: { latitude: pos.coords.latitude, longitude: pos.coords.longitude },
            source: 'web',
          }),
        async () => resolve(await getIpFallbackLocation()),
        { enableHighAccuracy: false, timeout: 8000, maximumAge: 60000 },
      );
    });
  }

  try {
    // Check native module presence before requiring expo-location, because importing
    // expo-location calls requireNativeModule('ExpoLocation') at top level.
    const nativeLocation = requireOptionalNativeModule('ExpoLocation');
    if (!nativeLocation) {
      return await getIpFallbackLocation();
    }

    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const Location = require('expo-location');
    if (!Location?.requestForegroundPermissionsAsync) {
      return await getIpFallbackLocation();
    }

    const { status } = await Location.requestForegroundPermissionsAsync();
    if (status !== 'granted') {
      return {
        ok: false,
        reason: 'denied',
        message: 'Location permission was denied. Enable location access to find nearby doctors.',
      };
    }

    const lastKnown = await Location.getLastKnownPositionAsync({
      maxAge: 120000,
    }).catch(() => null);

    if (lastKnown?.coords) {
      return {
        ok: true,
        coords: {
          latitude: lastKnown.coords.latitude,
          longitude: lastKnown.coords.longitude,
        },
        source: 'gps',
      };
    }

    const current = await Location.getCurrentPositionAsync({
      accuracy: Location.Accuracy?.Balanced ?? 3,
    });

    return {
      ok: true,
      coords: {
        latitude: current.coords.latitude,
        longitude: current.coords.longitude,
      },
      source: 'gps',
    };
  } catch {
    return await getIpFallbackLocation();
  }
}
