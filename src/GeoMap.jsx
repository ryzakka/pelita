import React, { useEffect, useRef, useState } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";

const pin = L.divIcon({
  className: "office-pin",
  html: "<span></span>",
  iconSize: [26, 26],
  iconAnchor: [13, 26],
});
export default function GeoMap({ sites, position, selected = -1, onMove }) {
  const ref = useRef();
  const instance = useRef();
  const move = useRef();
  move.current = onMove;
  const [offline, setOffline] = useState(false);
  useEffect(() => {
    const map = L.map(ref.current, {
      scrollWheelZoom: false,
      attributionControl: true,
    }).setView([-2, 118], 4);
    instance.current = map;
    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
      maxZoom: 19,
      attribution:
        '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
    })
      .on("tileerror", () => setOffline(true))
      .on("tileload", () => setOffline(false))
      .addTo(map);
    map.on("click", (e) => move.current?.(e.latlng.wrap()));
    const observer = new ResizeObserver(() => map.invalidateSize());
    observer.observe(ref.current);
    return () => {
      observer.disconnect();
      map.remove();
    };
  }, []);
  useEffect(() => {
    const map = instance.current;
    const markers = L.layerGroup().addTo(map);
    const bounds = L.latLngBounds([]);
    sites.forEach((s, i) => {
      if (!valid(s)) return;
      const point = [Number(s.lat), Number(s.lng)];
      const chosen = selected === i;
      const circle = L.circle(point, {
        radius: Number(s.radius_m) || 1,
        color: chosen ? "#12594d" : "#398c75",
        weight: 2,
        fillOpacity: 0.13,
        interactive: false,
      }).addTo(markers);
      if (selected === -1 || chosen) bounds.extend(circle.getBounds());
      const label = document.createElement("span");
      label.textContent = s.name + " · " + s.radius_m + " m";
      L.marker(point, {
        icon: pin,
        draggable: chosen && !!move.current,
        title: s.name,
        opacity: chosen || !move.current ? 1 : 0.65,
      })
        .on("dragend", (e) => move.current?.(e.target.getLatLng().wrap()))
        .bindTooltip(label)
        .addTo(markers);
    });
    if (position) {
      const point = [position.lat, position.lng];
      L.circleMarker(point, {
        radius: 8,
        color: "#fff",
        weight: 3,
        fillColor: "#2260c7",
        fillOpacity: 1,
      })
        .bindTooltip("Posisi saya")
        .addTo(markers);
      bounds.extend(point);
    }
    if (bounds.isValid())
      map.fitBounds(bounds, { padding: [24, 24], maxZoom: 17, animate: false });
    return () => markers.remove();
  }, [sites, position, selected]);
  return (
    <div>
      <div
        className="geoMap"
        ref={ref}
        role="region"
        aria-label="Peta lokasi kantor"
      />
      {offline && (
        <p>Peta dasar gagal dimuat. Cek koneksi atau gunakan koordinat GPS.</p>
      )}
    </div>
  );
}
function valid(s) {
  return (
    s.lat !== "" &&
    s.lng !== "" &&
    Math.abs(s.lat) <= 90 &&
    Math.abs(s.lng) <= 180 &&
    s.radius_m > 0 &&
    s.radius_m <= 100000
  );
}
