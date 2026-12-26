// The map runs as a small Leaflet page inside a WebView: OpenStreetMap needs no API key or billing account.
// It exposes one function, show(trucks), which the app calls whenever positions change.
export const MAP_PAGE = `<!DOCTYPE html>
<html lang="mn"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, user-scalable=no">
<link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/leaflet@1.9.4/dist/leaflet.css" integrity="sha384-sHL9NAb7lN7rfvG5lfHpm643Xkcjzp4jFvuavGOndn6pjVqS6ny56CAt3nsEVT4H" crossorigin="anonymous">
<script src="https://cdn.jsdelivr.net/npm/leaflet@1.9.4/dist/leaflet.js" integrity="sha384-cxOPjt7s7Iz04uaHJceBmS+qpjv2JkIHNVcuOrM+YHwZOmJGBXI00mdUXEq65HTH" crossorigin="anonymous"></script>
<style>
html, body, #map { margin: 0; height: 100%; background: #eef1f8; }
.truck { display: flex !important; flex-direction: column; align-items: center; justify-content: flex-end; gap: 3px; font: 600 12px sans-serif; color: #16203a; }
.truck span { background: #fff; border-radius: 6px; padding: 1px 6px; white-space: nowrap; box-shadow: 0 1px 4px #16203a44; }
.truck i { width: 18px; height: 18px; border-radius: 50%; border: 3px solid #fff; box-shadow: 0 1px 5px #16203a66; background: #14804a; }
.truck.busy i { background: #a85a00; }
.truck.me i { background: #1d4fc4; }
#me { position: absolute; z-index: 1000; right: 12px; top: 12px; padding: 10px 14px; border: 0; border-radius: 12px; background: #fff; color: #1d4fc4; font: 600 14px sans-serif; box-shadow: 0 2px 8px #16203a44; }
</style></head><body><div id="map"></div><button id="me" hidden>Миний байршил</button><script>
var map = L.map('map', { zoomControl: false }).setView([47.9189, 106.9176], 13);
map.attributionControl.setPrefix(false);
L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '&copy; OpenStreetMap' }).addTo(map);
var layer = L.layerGroup().addTo(map), me = null, following = true;
// Follows the driver until they move the map themselves; the button starts following again.
var button = document.getElementById('me');
function follow(on) { following = on; button.hidden = on || !me; if (on && me) map.setView(me, Math.max(map.getZoom(), 14)); }
map.on('dragstart', function () { follow(false); });
button.onclick = function () { follow(true); };
function show(trucks) {
  layer.clearLayers();
  me = null;
  trucks.forEach(function (t) {
    var label = document.createElement('div');
    label.appendChild(document.createElement('span')).textContent = t.label;
    label.appendChild(document.createElement('i'));
    label.style.cssText = 'display:contents';
    var icon = L.divIcon({ className: 'truck ' + (t.me ? 'me' : t.status), html: label, iconSize: [120, 48], iconAnchor: [60, 36] });
    L.marker([t.lat, t.lng], { icon: icon, interactive: false, zIndexOffset: t.me ? 1000 : 0 }).addTo(layer);
    if (t.me) me = [t.lat, t.lng];
  });
  follow(following);
}
</script></body></html>`;
