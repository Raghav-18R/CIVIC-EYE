import { MapContainer, TileLayer, CircleMarker, Popup } from "react-leaflet";
import type { Incident } from "../lib/api";
export function MapPanel({ incidents }: { incidents: Incident[] }) {
  if (!incidents.length) return <p>No matching incidents.</p>;
  return (
    <div className="map">
      <MapContainer
        key={incidents.map((i) => i.id).join()}
        bounds={incidents.map(
          (i) => [i.latitude, i.longitude] as [number, number],
        )}
        boundsOptions={{ maxZoom: 16, padding: [24, 24] }}
        scrollWheelZoom={false}
      >
        <TileLayer
          attribution="&copy; OpenStreetMap contributors"
          url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
        />
        {incidents.map((i) => (
          <CircleMarker
            key={i.id}
            radius={9}
            center={[i.latitude, i.longitude]}
            color="#075d61"
            fillOpacity={0.8}
          >
            <Popup>
              <a href={"/incidents/" + i.id}>{i.title}</a>
              <br />
              {i.status}
            </Popup>
          </CircleMarker>
        ))}
      </MapContainer>
    </div>
  );
}
