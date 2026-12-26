import { useEffect, useRef, useState } from 'react';
import { WebView } from 'react-native-webview';
import { MAP_PAGE } from './lib/mapPage';
import type { FleetTruck, VehicleType } from './lib/types';

type Props = { trucks: FleetTruck[]; me: string; types: VehicleType[] };

export const mapData = ({ trucks, me, types }: Props) =>
  trucks.map((t) => ({
    lat: t.lat,
    lng: t.lng,
    status: t.status,
    me: t.id === me,
    label: t.id === me ? 'Би' : `${t.name}, ${types.find((v) => v.code === t.vehicle_type)?.name ?? t.vehicle_type}`,
  }));

export function FleetMap(props: Props) {
  const web = useRef<WebView<object>>(null);
  const [ready, setReady] = useState(false);
  // "<" is escaped so that no driver name can break out of the script.
  const json = JSON.stringify(mapData(props)).replace(/</g, '\\u003c');

  useEffect(() => {
    if (ready) web.current?.injectJavaScript(`window.show && show(${json}); true;`);
  }, [ready, json]);

  return (
    <WebView<object> // the package's own default type rejects every prop
      ref={web}
      // OpenStreetMap asks apps to say who they are; the base address becomes the page's referrer.
      source={{ html: MAP_PAGE, baseUrl: process.env.EXPO_PUBLIC_WEB_URL || 'https://github.com/Orgil1221/PorterHub' }}
      applicationNameForUserAgent="TeeverHubDriver/1.0"
      originWhitelist={['*']}
      onLoadEnd={() => setReady(true)}
      setSupportMultipleWindows={false}
    />
  );
}
