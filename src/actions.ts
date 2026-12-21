import { useStore } from './store';
import { centroid, groupCorners, sameName } from './geom';
import { mapApi } from './mapApi';
import type { Group } from './types';

/** Mette la piazzola al centro della sua zona (se esiste) o al centro della vista. */
export function placeGroup(g: Group) {
  const st = useStore.getState();
  const zone = st.project.zones.find((z) => sameName(z.name, g.area));
  const [x, y] = zone && zone.coords.length >= 3 ? centroid(zone.coords) : mapApi.center();
  st.placeGroup(g.code, { x, y, rot: 0 });
  st.select({ kind: 'group', code: g.code });
  showOnMap([[x, y]]);
}

/** Passa alla vista mappa (se serve) e inquadra le coordinate. */
export function showOnMap(coords: [number, number][], padding = 150) {
  const st = useStore.getState();
  if (st.view !== 'mappa') {
    st.setView('mappa');
    // La mappa era nascosta: aspetta che torni visibile prima di inquadrare.
    setTimeout(() => {
      mapApi.map?.updateSize();
      if (coords.length > 1) mapApi.fit(coords, padding);
      else if (coords.length === 1) mapApi.map?.getView().setCenter(coords[0]);
    }, 50);
  } else if (coords.length > 1) mapApi.fit(coords, padding);
}

export function zoomToGroup(g: Group) {
  const c = groupCorners(g);
  useStore.getState().select({ kind: 'group', code: g.code });
  if (c) showOnMap(c);
}

