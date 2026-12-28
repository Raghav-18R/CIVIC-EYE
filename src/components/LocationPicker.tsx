import { useEffect } from "react";
import { divIcon, type Marker as LeafletMarker } from "leaflet";
import { MapContainer, Marker, TileLayer, useMapEvents } from "react-leaflet";

const pin = divIcon({
  className: "issue-pin",
  iconSize: [36, 46],
  iconAnchor: [18, 46],
  html: '<svg viewBox="0 0 36 46" aria-hidden="true"><path fill="#075d61" stroke="white" stroke-width="2" d="M18 44C14 38 2 26 2 17a16 16 0 0 1 32 0c0 9-12 21-16 27Z"/><circle cx="18" cy="17" r="7" fill="#64f4d8"/></svg>',
});

type Props = {
  point: [string, string];
  locked: boolean;
  onPick: (lat: number, lng: number) => void;
};

function Selection({ point, locked, onPick }: Props) {
  const map = useMapEvents({
    click({ latlng }) {
      if (!locked) onPick(latlng.lat, latlng.wrap().lng);
    },
  });
  const [lat, lng] = point.map(Number);
  const valid =
    point.every(Boolean) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180;
  useEffect(() => {
    if (!valid) return;
    const timer = setTimeout(() => {
      map.setView([lat, lng], Math.max(17, map.getZoom()), { animate: false });
    }, 250);
    return () => clearTimeout(timer);
  }, [lat, lng, valid, map]);
  return valid ? (
    <Marker
      position={[lat, lng]}
      icon={pin}
      title="Issue location"
      draggable={!locked}
      eventHandlers={{
        dragend(e) {
          const position = (e.target as LeafletMarker).getLatLng().wrap();
          if (!locked) onPick(position.lat, position.lng);
        },
      }}
    />
  ) : null;
}

export function LocationPicker(props: Props) {
  return (
    <>
      <p className="pin-help">
        Tap the map to place a pin. Drag it to adjust the issue location.
      </p>
      <div className="map location-picker">
        <MapContainer
          center={[22.6, 79]}
          zoom={4}
          maxZoom={19}
          scrollWheelZoom={false}
          worldCopyJump
        >
          <TileLayer
            maxZoom={19}
            attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
            url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
          />
          <Selection {...props} />
        </MapContainer>
      </div>
    </>
  );
}
