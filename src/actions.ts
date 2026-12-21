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
}

export function zoomToGroup(g: Group) {
  const c = groupCorners(g);
  if (c) mapApi.fit(c, 150);
  useStore.getState().select({ kind: 'group', code: g.code });
}

