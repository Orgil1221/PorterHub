import { registerRootComponent } from 'expo';

// Must load before the app: Android can start this file with no screen, only to run the location task.
import './src/lib/tracking';
import App from './src/App';

registerRootComponent(App);
