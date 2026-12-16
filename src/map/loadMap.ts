// Loaded on first visit to the map, so the Places grid opens without waiting for MapLibre.
import * as maplibregl from 'maplibre-gl';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';
import 'maplibre-gl/dist/maplibre-gl.css';

// Bundling breaks MapLibre's own worker lookup, so point it at the emitted file.
maplibregl.setWorkerUrl(workerUrl);
export default maplibregl;
