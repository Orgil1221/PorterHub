// The map runs as a page inside a WebView: HiHi's map of Mongolia, or OpenStreetMap when there is no key or HiHi fails.
// The app calls three functions: sheet(name, flat, tilted) hands over the pictures of a truck, show(trucks) sets the
// positions, showTrip(trip) marks where an order starts and ends, and null takes the marks off.
// The trucks move and turn as on the website: web/components/map.tsx and map-hihi.ts. Pictures come from web/tools/trucks.py.
const KEY = process.env.EXPO_PUBLIC_HIHI_KEY ?? '';
// Test keys work only on HiHi's test servers.
const SERVER = KEY.startsWith('hihi_pk_test_') ? 'dev-' : '';

export const MAP_PAGE = `<!DOCTYPE html>
<html lang="mn"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, user-scalable=no">
<style>
html, body { margin: 0; height: 100%; overflow: hidden; background: #eef1f8; -webkit-tap-highlight-color: transparent; }
/* The app's panel covers the lowest 20 px; the map's credit must stay uncovered. */
#map { position: absolute; inset: 0 0 20px; z-index: 0; background: #eef1f8; }
.leaflet-tile-pane { filter: saturate(0.3) contrast(0.88) brightness(1.06); }
#fade { position: absolute; z-index: 1; inset: 0 0 auto; height: 112px; pointer-events: none; background: linear-gradient(#1d4fc4f2, #1d4fc4d9 32%, #1d4fc480 62%, #1d4fc42e 84%, #1d4fc400); }
button { position: absolute; z-index: 2; right: 14px; border: 0; padding: 0; background: #fff; box-shadow: 0 2px 10px #16203a33; }
#me { bottom: 64px; width: 48px; height: 48px; border-radius: 50%; display: grid; place-items: center; }
#me svg { width: 26px; fill: none; stroke: #5a6480; stroke-width: 2; stroke-linecap: round; }
#me.on svg { stroke: #1d4fc4; }
#tilt { bottom: 124px; display: flex; padding: 4px; border-radius: 24px; }
#tilt span { display: grid; place-items: center; width: 40px; height: 40px; border-radius: 20px; font: 700 14px sans-serif; color: #5a6480; }
#tilt[aria-checked="false"] span:first-child, #tilt[aria-checked="true"] span:last-child { background: #1d4fc4; color: #fff; }
button[hidden] { display: none !important; }
.outer { width: 76px; height: 76px; pointer-events: none; background: none; border: 0; }
.truck { position: absolute; inset: 0; top: -4.56px; height: 76px; transform-origin: 50% 56%; }
.truck i, .truck u { position: absolute; }
.truck i { inset: 0; background-size: 800% 600%; }
.truck u { left: 50%; top: 56%; width: 62px; height: 48px; margin: -24px 0 0 -31px; border-radius: 50%; box-sizing: border-box; }
.slanted .truck u { height: 36px; margin-top: -18px; }
.truck.me u { background: #ffb21a66; border: 3px solid #ffb21a; }
.truck b { position: absolute; left: 50%; bottom: 80%; transform: translateX(-50%); display: flex; align-items: center; gap: 5px; padding: 2px 8px; border-radius: 9px; background: #fff; color: #16203a; font: 600 12px/18px sans-serif; white-space: nowrap; box-shadow: 0 1px 4px #16203a40; }
.truck b::before { content: ""; width: 8px; height: 8px; border-radius: 50%; background: #14804a; }
.truck.busy b::before { background: #d97a00; }
.truck.me b { background: #16203a; color: #fff; }
.truck.me b::before { display: none; }
.truck small { display: none; font-size: 12px; font-weight: 400; color: #5a6480; }
.truck.me small { color: #dde2ee; }
.truck.open small { display: inline; }
.truck::after { content: ""; position: absolute; inset: 13px; border-radius: 50%; pointer-events: auto; }
.far .truck:not(.me):not(.open) b { display: none; }
/* An order is on the map: the other trucks step back. */
.trip #fade { height: 76px; }
.trip .truck:not(.me):not(.open) { opacity: 0.4; }
.trip .truck:not(.me):not(.open) b { display: none; }
.end { width: 0; height: 0; pointer-events: none; background: none; border: 0; }
.end svg { position: absolute; left: -19px; bottom: -3px; width: 38px; height: 50px; filter: drop-shadow(0 2px 4px #16203a59); }
.end.about::before { content: ""; position: absolute; left: -30px; top: -30px; width: 60px; height: 60px; border-radius: 50%; background: var(--c); opacity: 0.2; }
.end.from { --c: #1d4fc4; } .end.to { --c: #ffb21a; }
.end div { position: absolute; left: 0; transform: translateX(-50%); width: max-content; max-width: 164px; box-sizing: border-box; padding: 4px 10px 5px; border-radius: 10px; background: #fff; color: #16203a; font: 600 13px/17px sans-serif; text-align: center; box-shadow: 0 1px 6px #16203a4d; }
.end.upper div { bottom: 52px; } .end.lower div { top: 9px; }
.end small { display: block; font: 700 11px/14px sans-serif; color: #1d4fc4; }
.end.to small { color: #8a4a00; }
.end span { display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
</style></head><body><div id="map"></div><div id="fade"></div>
<button id="tilt" role="switch" aria-checked="false" aria-label="3D харагдац" hidden><span>2D</span><span>3D</span></button>
<button id="me" class="on" aria-label="Миний байршил" hidden><svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="4"/><path d="M12 2v4M12 18v4M2 12h4M18 12h4"/></svg></button>
<script>
var KEY = ${JSON.stringify(KEY)}, SERVER = '${SERVER}';
var FRAMES = 48, COLUMNS = 8, JITTER_M = 8, JUMP_M = 3000, TURN_MS = 700, FRAME_MS = 40, LABELS_FROM = 12.5;
var place = { lat: 47.9189, lng: 106.9176 }, zoom = 14; // zoom levels are Leaflet's; HiHi shows the same one step lower
var view = null, latest = [], fleet = {}, me = null, following = true;
var meButton = document.getElementById('me'), tiltButton = document.getElementById('tilt');
var calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
function rad(d) { return d * Math.PI / 180; }
function offset(a, b) { return { east: (b.lng - a.lng) * 111320 * Math.cos(rad(a.lat)), north: (b.lat - a.lat) * 111320 }; }
function script(src, then, fail, integrity) {
  var s = document.createElement('script');
  if (integrity) { s.integrity = integrity; s.crossOrigin = 'anonymous'; }
  s.src = src; s.onload = then; s.onerror = fail;
  document.head.appendChild(s);
}
function freshBox() {
  var old = document.getElementById('map'), box = document.createElement('div');
  box.id = 'map';
  old.replaceWith(box);
  return box;
}
function moved(p, z) { place = p; zoom = z; document.body.classList.toggle('far', z < LABELS_FROM); }
function opened(v) {
  view = v; fleet = {}; me = null; parts = [];
  tiltButton.hidden = !v.tilt;
  show(latest);
  drawTrip();
}

function hihiMap() {
  var maps = hihi.maps, closed = false;
  maps.configure({ key: KEY, tilesOrigin: 'https://' + SERVER + 'tiles.hihi.mn', apiOrigin: 'https://' + SERVER + 'api.hihi.mn' });
  var box = freshBox();
  var map = new maps.Map(box, { center: place, zoom: zoom - 1, theme: 'light', language: 'mn' });
  function fail(error) {
    if (closed) return;
    closed = true;
    console.warn('HiHi map: ' + (error && error.code));
    try { map.destroy(); } catch (e) {}
    osm();
  }
  map.whenLoaded().catch(fail);
  map.on('error', function (e) {
    if (['invalid_api_key', 'api_key_revoked', 'api_key_restricted', 'scope_not_allowed', 'quota_exceeded', 'forbidden'].indexOf(e.error.code) >= 0) fail(e.error);
  });
  map.on('moveend', function (e) {
    if (closed) return;
    moved({ lng: e.center[0], lat: e.center[1] }, e.zoom + 1);
    tiltButton.setAttribute('aria-checked', String(e.pitch > 1));
  });
  map.on('move', function () { box.classList.toggle('slanted', map.getPitch() > 28); });
  var flatZoom = null;
  opened({
    go: function (p, z) { map.flyTo({ center: p, zoom: Math.max(map.getZoom(), z - 1), duration: calm ? 0 : 600 }); },
    tilt: function () {
      var on = map.getPitch() <= 1, now = map.getZoom(), ms = calm ? 0 : 700;
      if (on) {
        flatZoom = now < 15.7 ? now : null; // the 3D buildings fade in between 15 and 16
        map.flyTo({ center: following && me ? me : map.getCenter(), pitch: 55, zoom: Math.max(now, 15.7), duration: ms });
      } else {
        map.flyTo({ pitch: 0, bearing: 0, zoom: flatZoom !== null && Math.abs(now - 15.7) < 0.05 ? flatZoom : now, duration: ms });
      }
    },
    look: function () {
      var c = map.getCenter(), up = map.getBearing(), pitch = rad(map.getPitch());
      var perPixel = 78271.5 * Math.cos(rad(c[1])) / Math.pow(2, map.getZoom()), camera = box.clientHeight * 1.5;
      return { up: up, sizeAt: function (p) {
        if (pitch < 0.02) return 1;
        var o = offset({ lat: c[1], lng: c[0] }, p);
        var distance = camera + (o.north * Math.cos(rad(up)) + o.east * Math.sin(rad(up))) / perPixel * Math.sin(pitch);
        return distance > 0 ? Math.min(1.5, Math.max(0.6, camera / distance)) : 1;
      } };
    },
    busy: function () { return false; },
    line: function (path, color, width, dashed) { return new maps.Polyline({ path: path, color: color, width: width, dashed: dashed }).addTo(map); },
    pin: function (p, element) { element.style.zIndex = '2'; return new maps.Marker({ position: p, element: element, anchor: 'center' }).addTo(map); },
    fit: function (s, w, n, e, pad) { map.fitBounds([w, s, e, n], { padding: pad, maxZoom: 15, duration: calm ? 0 : 600 }); },
    add: function (p, element, onClick) {
      var outer = document.createElement('div');
      outer.className = 'outer';
      outer.appendChild(element);
      var marker = new maps.Marker({ position: p, element: outer, anchor: 'center' }).on('click', onClick).addTo(map);
      return {
        move: function (to) { marker.setPosition(to); },
        raise: function (up) { outer.style.zIndex = up ? '1' : ''; },
        remove: function () { marker.remove(); }
      };
    }
  });
}

var osmAsked = false;
function osm() {
  if (osmAsked) return;
  osmAsked = true;
  view = null;
  tiltButton.hidden = true;
  tiltButton.setAttribute('aria-checked', 'false');
  var css = document.createElement('link');
  css.rel = 'stylesheet'; css.crossOrigin = 'anonymous';
  css.integrity = 'sha384-sHL9NAb7lN7rfvG5lfHpm643Xkcjzp4jFvuavGOndn6pjVqS6ny56CAt3nsEVT4H';
  css.href = 'https://cdn.jsdelivr.net/npm/leaflet@1.9.4/dist/leaflet.css';
  document.head.appendChild(css);
  script('https://cdn.jsdelivr.net/npm/leaflet@1.9.4/dist/leaflet.js', function () {
    var map = L.map(freshBox(), { zoomControl: false }).setView(place, Math.round(zoom)), zooming = false;
    map.attributionControl.setPrefix(false);
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '&copy; OpenStreetMap' }).addTo(map);
    map.on('zoomstart', function () { zooming = true; });
    map.on('zoomend', function () { zooming = false; });
    map.on('moveend', function () { moved(map.getCenter(), map.getZoom()); });
    opened({
      go: function (p, z) { map.setView(p, Math.max(map.getZoom(), z)); },
      look: function () { return { up: 0, sizeAt: function () { return 1; } }; },
      busy: function () { return zooming; },
      line: function (path, color, width, dashed) { return L.polyline(path, { color: color, weight: width, dashArray: dashed ? '2 12' : null, interactive: false }).addTo(map); },
      pin: function (p, element) { return L.marker(p, { icon: L.divIcon({ className: '', html: element, iconSize: [0, 0] }), interactive: false, keyboard: false, zIndexOffset: 2000 }).addTo(map); },
      fit: function (s, w, n, e, pad) { map.fitBounds([[s, w], [n, e]], { paddingTopLeft: [pad.left, pad.top], paddingBottomRight: [pad.right, pad.bottom], maxZoom: 16, animate: !calm }); },
      add: function (p, element, onClick) {
        var marker = L.marker(p, { icon: L.divIcon({ className: 'outer', html: element, iconSize: [76, 76], iconAnchor: [38, 38] }) }).on('click', onClick).addTo(map);
        return {
          move: function (to) { marker.setLatLng(to); },
          raise: function (up) { marker.setZIndexOffset(up ? 1000 : 0); },
          remove: function () { marker.remove(); }
        };
      }
    });
  }, function () { osmAsked = false; setTimeout(start, 5000); }, 'sha384-cxOPjt7s7Iz04uaHJceBmS+qpjv2JkIHNVcuOrM+YHwZOmJGBXI00mdUXEq65HTH');
}

function start() {
  if (!KEY) return osm();
  if (window.hihi) return hihiMap();
  script('https://' + SERVER + 'tiles.hihi.mn/sdk/v1/maps.js?key=' + encodeURIComponent(KEY), function () {
    try { hihiMap(); } catch (e) { console.warn(String(e)); osm(); }
  }, osm);
}

function truck(t) {
  var element = document.createElement('div');
  var picture = element.appendChild(document.createElement('i'));
  element.insertBefore(document.createElement('u'), picture);
  var label = element.appendChild(document.createElement('b')), name = label.appendChild(document.createElement('span'));
  var detail = label.appendChild(document.createElement('small'));
  var at = { lat: t.lat, lng: t.lng }, from = at, to = at, started = performance.now(), lasts = 0;
  var heading = 120, turnFrom = 120, turnBy = 0, shown = -1, size = 1, open = false, now = t;
  function dress() {
    element.className = 'truck ' + now.status + (now.me ? ' me' : '') + (open ? ' open' : '');
    picture.className = 'm-' + now.sheet;
    name.textContent = now.label;
    detail.textContent = now.detail;
  }
  dress();
  var marker = view.add(at, element, function () { open = !open; dress(); });
  return {
    remove: marker.remove,
    report: function (next) {
      now = next;
      dress();
      marker.raise(next.me);
      if (next.lat === to.lat && next.lng === to.lng) return;
      var time = performance.now(), o = offset(at, next), metres = Math.hypot(o.east, o.north);
      // Arrive about when the following report is due, so the truck keeps rolling.
      lasts = calm || metres > JUMP_M ? 0 : Math.min(32000, Math.max(6000, time - started));
      from = at; to = { lat: next.lat, lng: next.lng }; started = time; turnFrom = heading;
      turnBy = metres > JITTER_M ? ((Math.atan2(o.east, o.north) * 180 / Math.PI - heading + 540) % 360) - 180 : 0;
    },
    draw: function (time, look) {
      var passed = time - started;
      if (at !== to) {
        var part = lasts ? Math.min(1, passed / lasts) : 1;
        at = part === 1 ? to : { lat: from.lat + (to.lat - from.lat) * part, lng: from.lng + (to.lng - from.lng) * part };
        marker.move(at);
      }
      var s = Math.round(look.sizeAt(at) * 100) / 100;
      if (s !== size) element.style.transform = 'scale(' + (size = s) + ')';
      heading = (turnFrom + turnBy * (lasts ? Math.min(1, passed / TURN_MS) : 1) + 360) % 360;
      var frame = Math.round(((heading - look.up + 720) % 360) / 360 * FRAMES) % FRAMES;
      if (frame !== shown) {
        shown = frame;
        picture.style.backgroundPosition = (frame % COLUMNS) / (COLUMNS - 1) * 100 + '% ' + Math.floor(frame / COLUMNS) / (FRAMES / COLUMNS - 1) * 100 + '%';
      }
    }
  };
}

function show(trucks) {
  latest = trucks;
  var before = me, here = {};
  me = null;
  trucks.forEach(function (t) {
    here[t.id] = true;
    if (t.me) me = { lat: t.lat, lng: t.lng };
    if (view) (fleet[t.id] = fleet[t.id] || truck(t)).report(t);
  });
  Object.keys(fleet).forEach(function (id) { if (!here[id]) { fleet[id].remove(); delete fleet[id]; } });
  meButton.hidden = !me;
  if (!before && me) fitTrip();
  if (view && me && following && !(before && before.lat === me.lat && before.lng === me.lng)) view.go(me, 14);
}

// The order on the map. The way by road comes from HiHi; without it a dotted line only joins the two ends.
var trip = null, parts = [], ways = {}, fitted = false, NEAR_M = 60000;
function showTrip(next) {
  var same = trip && next && trip.key === next.key, had = trip;
  trip = next;
  document.body.classList.toggle('trip', !!next);
  drawTrip();
  if (next && !same) { follow(false); fitted = true; fitTrip(); findWay(next); }
  if (!next && had) { fitted = false; follow(true); }
}
function wayKey(t) { return [t.from.lat, t.from.lng, t.to.lat, t.to.lng].join(); }
function findWay(t) {
  var key = wayKey(t);
  if (!KEY || ways[key]) return;
  if (!window.hihi) { setTimeout(function () { if (trip === t && window.hihi) findWay(t); }, 3000); return; }
  hihi.maps.services.directions({ profile: 'car', origin: { location: { lat: t.from.lat, lng: t.from.lng } }, destination: { location: { lat: t.to.lat, lng: t.to.lng } }, geometry: 'geojson', steps: false }).then(function (answer) {
    var best = answer.routes[0];
    if (!best || typeof best.geometry === 'string') return;
    ways[key] = best.geometry.coordinates.map(function (c) { return { lat: c[1], lng: c[0] }; });
    if (trip && wayKey(trip) === key) { drawTrip(); fitTrip(); }
  }).catch(function (e) { console.warn('HiHi directions: ' + (e && e.code)); });
}
function pinFor(kind, end, upper, exact) {
  var element = document.createElement('div');
  element.className = 'end ' + kind + (upper ? ' upper' : ' lower') + (exact ? '' : ' about');
  element.innerHTML = '<svg viewBox="0 0 38 50"><path d="M19 47C19 47 35 30 35 18A16 16 0 0 0 3 18C3 30 19 47 19 47Z" fill="' + (kind === 'from' ? '#1d4fc4' : '#ffb21a') + '" stroke="#fff" stroke-width="2.5"/>' +
    (kind === 'from' ? '<path d="M19 25V11M13 17l6-6 6 6" stroke="#fff"' : '<path d="M19 11v14M13 19l6 6 6-6" stroke="#16203a"') + ' stroke-width="3" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  var box = element.appendChild(document.createElement('div'));
  box.appendChild(document.createElement('small')).textContent = kind === 'from' ? 'Хаанаас' : 'Хаашаа';
  box.appendChild(document.createElement('span')).textContent = end.name;
  return element;
}
function drawTrip() {
  if (!view) return;
  parts.forEach(function (part) { part.remove(); });
  parts = [];
  if (!trip) return;
  var way = ways[wayKey(trip)];
  if (way) parts.push(view.line(way, '#ffffff', 9, false), view.line(way, '#1d4fc4', 5, false));
  else parts.push(view.line([trip.from, trip.to], '#1d4fc4', 4, true));
  // The names go outwards, above the northern end and below the southern one, so they never cover each other.
  var fromUpper = trip.from.lat >= trip.to.lat;
  parts.push(view.pin(trip.to, pinFor('to', trip.to, !fromUpper, trip.exact)), view.pin(trip.from, pinFor('from', trip.from, fromUpper, trip.exact)));
}
/** Both ends, the way, and the driver when they are in the same city. */
function fitTrip() {
  if (!view || !trip || !fitted) return;
  var all = [trip.from, trip.to].concat(ways[wayKey(trip)] || []);
  if (me) { var o = offset(me, trip.from); if (Math.hypot(o.east, o.north) < NEAR_M) all.push(me); }
  var lats = all.map(function (p) { return p.lat; }), lngs = all.map(function (p) { return p.lng; });
  view.fit(Math.min.apply(null, lats), Math.min.apply(null, lngs), Math.max.apply(null, lats), Math.max.apply(null, lngs), { top: 128, right: 110, bottom: 62, left: 84 });
}
// The app's panel grows and shrinks; the map itself hears of it first.
addEventListener('resize', function () { setTimeout(fitTrip, 250); });

function sheet(name, flat, tilted) {
  // Decoded first, so that no truck blinks when the map tilts.
  Promise.all([flat, tilted].map(function (data) {
    var image = new Image();
    image.src = data;
    return image.decode().catch(function () {});
  })).then(function () {
    var style = document.createElement('style');
    style.textContent = '.m-' + name + '{background-image:url(' + flat + ')}.slanted .m-' + name + '{background-image:url(' + tilted + ')}';
    document.head.appendChild(style);
  });
}

// Follows the driver until they move the map themselves; the button starts following again.
function follow(on) { following = on; meButton.className = on ? 'on' : ''; if (on && me && view) view.go(me, 14); }
var down = null;
addEventListener('pointerdown', function (e) { down = e.target.closest('#map') ? { x: e.clientX, y: e.clientY } : null; }, true);
addEventListener('pointermove', function (e) { if (down && (following || fitted) && Math.hypot(e.clientX - down.x, e.clientY - down.y) > 10) { fitted = false; follow(false); } }, true);
addEventListener('pointerup', function () { down = null; }, true);
meButton.onclick = function () { fitted = false; follow(true); };
tiltButton.onclick = function () { if (view && view.tilt) view.tilt(); };

var last = 0;
requestAnimationFrame(function step(time) {
  requestAnimationFrame(step);
  if (!view || view.busy() || time - last < FRAME_MS) return;
  last = time;
  var look = view.look();
  for (var id in fleet) fleet[id].draw(time, look);
});
start();
</script></body></html>`;
