import { useEffect, useRef, useState } from 'react';
import { WebView } from 'react-native-webview';
import { MAP_PAGE } from './lib/mapPage';
import { loadSheet, sheetName } from './lib/trucks';
import type { FleetTruck, Trip, VehicleType } from './lib/types';

type Props = { trucks: FleetTruck[]; me: string; types: VehicleType[]; trip: Trip | null };

// "<" is escaped so that nothing a person typed can break out of the script.
const script = (data: unknown) => JSON.stringify(data).replace(/</g, '\\u003c');

const mapData = ({ trucks, me, types }: Props) =>
  trucks.map((t) => ({
    id: t.id,
    lat: t.lat,
    lng: t.lng,
    status: t.status,
    me: t.id === me,
    sheet: sheetName(t.vehicle_type, t.status === 'busy'),
    label: t.id === me ? 'Би' : t.name,
    detail: `${types.find((v) => v.code === t.vehicle_type)?.name ?? t.vehicle_type}, ${t.status === 'busy' ? 'ачаатай' : 'сул'}`,
  }));

export function FleetMap(props: Props) {
  const web = useRef<WebView<object>>(null);
  const [page, setPage] = useState(0); // counts loaded pages; each new one needs its pictures and trucks
  const given = useRef({ page: 0, sheets: new Set<string>() });
  const [run, setRun] = useState(0);
  const trucks = mapData(props);
  const json = script(trucks);
  const trip = script(props.trip);
  const sheets = [...new Set(trucks.map((t) => t.sheet))].sort().join();

  useEffect(() => {
    if (page) web.current?.injectJavaScript(`window.show && show(${json}); true;`);
  }, [page, json]);

  useEffect(() => {
    if (page) web.current?.injectJavaScript(`window.showTrip && showTrip(${trip}); true;`);
  }, [page, trip]);

  useEffect(() => {
    if (!page) return;
    if (given.current.page !== page) given.current = { page, sheets: new Set() };
    const { sheets: done } = given.current;
    for (const name of sheets ? sheets.split(',') : []) {
      if (done.has(name)) continue;
      done.add(name);
      loadSheet(name).then(
        ([flat, tilted]) => web.current?.injectJavaScript(`window.sheet && sheet('${name}', '${flat}', '${tilted}'); true;`),
        (error) => {
          console.warn(error);
          done.delete(name);
        },
      );
    }
  }, [page, sheets, json]);

  // Android ends the page's process when memory runs short; open the map again.
  const restart = () => {
    given.current.page = 0;
    setPage(0);
    setRun((n) => n + 1);
  };

  return (
    <WebView<object> // the package's own default type rejects every prop
      key={run}
      ref={web}
      // The base address becomes the page's origin and referrer: HiHi's key must allow it, and OpenStreetMap asks apps to say who they are.
      source={{ html: MAP_PAGE, baseUrl: process.env.EXPO_PUBLIC_WEB_URL || 'https://github.com/Orgil1221/PorterHub' }}
      applicationNameForUserAgent="TeeverHubDriver/1.0"
      originWhitelist={['*']}
      onLoadEnd={() => setPage((n) => n + 1)}
      onRenderProcessGone={restart}
      onContentProcessDidTerminate={restart}
      setSupportMultipleWindows={false}
      style={{ backgroundColor: '#eef1f8' }}
    />
  );
}
