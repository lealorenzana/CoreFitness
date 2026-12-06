import { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { MapPin } from '@phosphor-icons/react';
import { directionsUrl, type FinderGym } from '../../lib/api/gyms';

/** A noninteractive map preview of the existing gym pin. Scrolling always belongs to the page. */
export default function GymLocationPreview({ gym }: { gym: Pick<FinderGym, 'name' | 'latitude' | 'longitude' | 'address'> }) {
  const box = useRef<HTMLDivElement>(null);
  const [status, setStatus] = useState<'loading' | 'ready' | 'failed'>('loading');
  useEffect(() => {
    if (!box.current || gym.latitude == null || gym.longitude == null) return;
    const map = L.map(box.current, {
      zoomControl: false, attributionControl: false, dragging: false, scrollWheelZoom: false,
      doubleClickZoom: false, boxZoom: false, keyboard: false, touchZoom: false,
    }).setView([gym.latitude, gym.longitude], 16);
    let alive = true, loaded = false;
    const tiles = L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19 });
    tiles.on('tileload', () => { loaded = true; if (alive) setStatus('ready'); });
    tiles.on('tileerror', () => { if (alive && !loaded) setStatus('failed'); });
    tiles.addTo(map);
    L.circleMarker([gym.latitude, gym.longitude], {
      radius: 9, color: '#fff', weight: 3, fillColor: 'var(--color-primary)', fillOpacity: 1,
    }).addTo(map);
    const resize = new ResizeObserver(() => map.invalidateSize());
    resize.observe(box.current);
    return () => { alive = false; resize.disconnect(); map.remove(); };
  }, [gym.latitude, gym.longitude]);

  return <div className="fyg-map-preview" data-map-status={status}>
    <div ref={box} className="fyg-map-canvas" role="img" aria-label={`Map showing ${gym.name} at its saved gym location`} />
    {status !== 'ready' && <span className="fyg-map-status"><MapPin size={18} aria-hidden="true" />{status === 'loading' ? 'Loading map…' : 'Map preview unavailable. Directions are still available.'}</span>}
    <a className="fyg-map-open" href={directionsUrl(gym)} target="_blank" rel="noopener noreferrer" aria-label={`Open directions to ${gym.name}`} />
    <a className="fyg-map-credit" href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">© OpenStreetMap contributors</a>
  </div>;
}
