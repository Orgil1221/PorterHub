import { Asset } from 'expo-asset';
import { File } from 'expo-file-system';

// Drawn by web/tools/trucks.mjs. A "full" truck has boxes on its bed. Each sheet holds the truck in 48 directions:
// one seen from above, one lower for the tilted map.
const SHEETS: Record<string, [number, number]> = {
  porter: [require('../../assets/trucks/porter.webp'), require('../../assets/trucks/porter-3d.webp')],
  'porter-full': [require('../../assets/trucks/porter-full.webp'), require('../../assets/trucks/porter-full-3d.webp')],
  bongo: [require('../../assets/trucks/bongo.webp'), require('../../assets/trucks/bongo-3d.webp')],
  'bongo-full': [require('../../assets/trucks/bongo-full.webp'), require('../../assets/trucks/bongo-full-3d.webp')],
  amjirgaa: [require('../../assets/trucks/amjirgaa.webp'), require('../../assets/trucks/amjirgaa-3d.webp')],
  'amjirgaa-full': [require('../../assets/trucks/amjirgaa-full.webp'), require('../../assets/trucks/amjirgaa-full-3d.webp')],
  mayati: [require('../../assets/trucks/mayati.webp'), require('../../assets/trucks/mayati-3d.webp')],
  'mayati-full': [require('../../assets/trucks/mayati-full.webp'), require('../../assets/trucks/mayati-full-3d.webp')],
  kran: [require('../../assets/trucks/kran.webp'), require('../../assets/trucks/kran-3d.webp')],
  'kran-full': [require('../../assets/trucks/kran-full.webp'), require('../../assets/trucks/kran-full-3d.webp')],
  tonn5: [require('../../assets/trucks/tonn5.webp'), require('../../assets/trucks/tonn5-3d.webp')],
  'tonn5-full': [require('../../assets/trucks/tonn5-full.webp'), require('../../assets/trucks/tonn5-full-3d.webp')],
  samosval: [require('../../assets/trucks/samosval.webp'), require('../../assets/trucks/samosval-3d.webp')],
  'samosval-full': [require('../../assets/trucks/samosval-full.webp'), require('../../assets/trucks/samosval-full-3d.webp')],
  shlanz: [require('../../assets/trucks/shlanz.webp'), require('../../assets/trucks/shlanz-3d.webp')],
  'shlanz-full': [require('../../assets/trucks/shlanz-full.webp'), require('../../assets/trucks/shlanz-full-3d.webp')],
};

const PHOTOS: Record<string, { empty: number; full: number }> = {
  porter: { empty: require('../../assets/trucks/porter-photo.webp'), full: require('../../assets/trucks/porter-full-photo.webp') },
  bongo: { empty: require('../../assets/trucks/bongo-photo.webp'), full: require('../../assets/trucks/bongo-full-photo.webp') },
  amjirgaa: { empty: require('../../assets/trucks/amjirgaa-photo.webp'), full: require('../../assets/trucks/amjirgaa-full-photo.webp') },
  mayati: { empty: require('../../assets/trucks/mayati-photo.webp'), full: require('../../assets/trucks/mayati-full-photo.webp') },
  kran: { empty: require('../../assets/trucks/kran-photo.webp'), full: require('../../assets/trucks/kran-full-photo.webp') },
  tonn5: { empty: require('../../assets/trucks/tonn5-photo.webp'), full: require('../../assets/trucks/tonn5-full-photo.webp') },
  samosval: { empty: require('../../assets/trucks/samosval-photo.webp'), full: require('../../assets/trucks/samosval-full-photo.webp') },
  shlanz: { empty: require('../../assets/trucks/shlanz-photo.webp'), full: require('../../assets/trucks/shlanz-full-photo.webp') },
};

/** Which drawn truck stands for this type. Types added by an admin look like a Porter. */
const model = (type: string) => (type in PHOTOS ? type : 'porter');

export const truckPhoto = (type: string, loaded = false) => PHOTOS[model(type)][loaded ? 'full' : 'empty'];
export const sheetName = (type: string, loaded: boolean) => model(type) + (loaded ? '-full' : '');

const loading = new Map<string, Promise<string[]>>();

/** Both pictures of a sheet as data addresses, because the map's page cannot open the app's files. */
export function loadSheet(name: string) {
  let sheet = loading.get(name);
  if (!sheet) {
    sheet = Promise.all(
      SHEETS[name].map(async (file) => {
        const asset = Asset.fromModule(file);
        // In the installed app a picture is a resource with a bare name. Expo calls that downloaded, but it is no file yet.
        if (!asset.localUri?.includes(':')) asset.downloaded = false;
        await asset.downloadAsync();
        return `data:image/webp;base64,${await new File(asset.localUri!).base64()}`;
      }),
    );
    sheet.catch(() => loading.delete(name)); // so that the next attempt starts again
    loading.set(name, sheet);
  }
  return sheet;
}
