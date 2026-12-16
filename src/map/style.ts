import type { StyleSpecification, ExpressionSpecification } from 'maplibre-gl';

// Same palette and layer order as the prototype's canvas renderer, drawn by
// MapLibre from OpenFreeMap vector tiles (free, no API key).
const palette = {
  light: { land: '#f1f0ec', forest: '#b9dfbd', park: '#c8e7cc', sea: '#a9d7f1', bld: '#e2dfdb', stream: '#9fd1ee', rail: '#c4c4ce', lane: '#fafaf8', street: '#fff', casing: '#d7d6d2', artery: '#fff4cc', cable: '#8f96a4', text: '#475261', minor: '#66707a', halo: '#ffffffeb', blue: '#326488' },
  dark: { land: '#2a2d33', forest: '#1c433d', park: '#244841', sea: '#142f45', bld: '#363b44', stream: '#1a3c53', rail: '#696479', lane: '#424852', street: '#545c69', casing: '#20252c', artery: '#897961', cable: '#98a4bb', text: '#e9edf2', minor: '#c9cfd9', halo: '#1b1c23e0', blue: '#9bcced' },
};

const name: ExpressionSpecification = ['coalesce', ['get', 'name:en'], ['get', 'name:latin'], ['get', 'name']];
const width = (base: number): ExpressionSpecification => ['interpolate', ['exponential', 1.6], ['zoom'], 10, base * 0.25, 14, base, 17, base * 2.6];
const streets = ['secondary', 'tertiary', 'minor'];
const arteries = ['motorway', 'trunk', 'primary'];

export function mapStyle(theme: 'light' | 'dark'): StyleSpecification {
  const c = palette[theme];
  return {
    version: 8,
    glyphs: 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf',
    sources: { omt: { type: 'vector', url: 'https://tiles.openfreemap.org/planet' } },
    layers: [
      { id: 'land', type: 'background', paint: { 'background-color': c.land } },
      { id: 'forest', type: 'fill', source: 'omt', 'source-layer': 'landcover', filter: ['==', ['get', 'class'], 'wood'], paint: { 'fill-color': c.forest } },
      { id: 'park', type: 'fill', source: 'omt', 'source-layer': 'park', paint: { 'fill-color': c.park } },
      { id: 'grass', type: 'fill', source: 'omt', 'source-layer': 'landcover', filter: ['==', ['get', 'class'], 'grass'], paint: { 'fill-color': c.park } },
      { id: 'sea', type: 'fill', source: 'omt', 'source-layer': 'water', paint: { 'fill-color': c.sea } },
      { id: 'stream', type: 'line', source: 'omt', 'source-layer': 'waterway', paint: { 'line-color': c.stream, 'line-width': width(1.5) } },
      { id: 'bld', type: 'fill', source: 'omt', 'source-layer': 'building', minzoom: 13.5, paint: { 'fill-color': c.bld } },
      { id: 'rail', type: 'line', source: 'omt', 'source-layer': 'transportation', filter: ['in', ['get', 'class'], ['literal', ['rail', 'transit']]], paint: { 'line-color': c.rail, 'line-width': width(2) } },
      { id: 'lane', type: 'line', source: 'omt', 'source-layer': 'transportation', minzoom: 14, filter: ['in', ['get', 'class'], ['literal', ['service', 'track', 'path']]], layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': c.lane, 'line-width': width(1.7) } },
      { id: 'street-casing', type: 'line', source: 'omt', 'source-layer': 'transportation', filter: ['in', ['get', 'class'], ['literal', streets]], layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': c.casing, 'line-width': width(4.6) } },
      { id: 'artery-casing', type: 'line', source: 'omt', 'source-layer': 'transportation', filter: ['in', ['get', 'class'], ['literal', arteries]], layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': c.casing, 'line-width': width(7.2) } },
      { id: 'street', type: 'line', source: 'omt', 'source-layer': 'transportation', filter: ['in', ['get', 'class'], ['literal', streets]], layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': c.street, 'line-width': width(3.4) } },
      { id: 'artery', type: 'line', source: 'omt', 'source-layer': 'transportation', filter: ['in', ['get', 'class'], ['literal', arteries]], layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': c.artery, 'line-width': width(6) } },
      { id: 'cable', type: 'line', source: 'omt', 'source-layer': 'transportation', filter: ['==', ['get', 'class'], 'aerialway'], paint: { 'line-color': c.cable, 'line-width': 1.6, 'line-dasharray': [3, 2.5] } },
      { id: 'road-names', type: 'symbol', source: 'omt', 'source-layer': 'transportation_name', minzoom: 14, layout: { 'symbol-placement': 'line', 'text-field': name, 'text-font': ['Noto Sans Regular'], 'text-size': 10.5 }, paint: { 'text-color': c.minor, 'text-halo-color': c.halo, 'text-halo-width': 1.3 } },
      { id: 'water-names', type: 'symbol', source: 'omt', 'source-layer': 'water_name', layout: { 'text-field': name, 'text-font': ['Noto Sans Bold'], 'text-size': 12 }, paint: { 'text-color': c.blue, 'text-halo-color': c.halo, 'text-halo-width': 1.6 } },
      { id: 'local-names', type: 'symbol', source: 'omt', 'source-layer': 'place', minzoom: 12, filter: ['in', ['get', 'class'], ['literal', ['suburb', 'neighbourhood', 'quarter', 'village', 'hamlet', 'island']]], layout: { 'text-field': name, 'text-font': ['Noto Sans Bold'], 'text-size': 12 }, paint: { 'text-color': c.text, 'text-halo-color': c.halo, 'text-halo-width': 1.6 } },
      { id: 'major-names', type: 'symbol', source: 'omt', 'source-layer': 'place', maxzoom: 13, filter: ['in', ['get', 'class'], ['literal', ['city', 'town', 'island']]], layout: { 'text-field': name, 'text-font': ['Noto Sans Bold'], 'text-size': 14 }, paint: { 'text-color': c.text, 'text-halo-color': c.halo, 'text-halo-width': 1.8 } },
    ],
  };
}
