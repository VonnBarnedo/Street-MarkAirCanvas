/**
 * gps.js
 * Browser Geolocation API wrapper for attaching inspection GPS coordinates.
 * Handles permission denials, timeouts, and unavailable devices gracefully.
 */

export function requestCurrentLocation(options = {}) {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) {
      reject(
        new Error('Geolocation is not supported by this browser. You can still submit without GPS.')
      );
      return;
    }

    const geoOptions = {
      enableHighAccuracy: options.enableHighAccuracy ?? true,
      timeout: options.timeout ?? 10000,
      maximumAge: options.maximumAge ?? 30000,
    };

    navigator.geolocation.getCurrentPosition(
      (position) => {
        const latitude = Number(position.coords.latitude.toFixed(6));
        const longitude = Number(position.coords.longitude.toFixed(6));
        const accuracy = Math.round(position.coords.accuracy || 0);
        resolve({
          latitude,
          longitude,
          accuracy,
          timestamp: new Date(position.timestamp).toISOString(),
        });
      },
      (err) => {
        if (err.code === err.PERMISSION_DENIED) {
          reject(
            new Error(
              'Location permission was denied. Enable browser location access or submit with a manual location summary.'
            )
          );
          return;
        }
        if (err.code === err.POSITION_UNAVAILABLE) {
          reject(
            new Error(
              'GPS signal is currently unavailable on this device. You can still submit with a location summary.'
            )
          );
          return;
        }
        if (err.code === err.TIMEOUT) {
          reject(
            new Error(
              'Location request timed out. Try again outdoors or submit with a location summary.'
            )
          );
          return;
        }
        reject(new Error(`Unable to retrieve GPS coordinates: ${err.message}`));
      },
      geoOptions
    );
  });
}
