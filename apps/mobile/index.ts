import { registerRootComponent } from 'expo';
import { AppRegistry } from 'react-native';
import { App } from './src/App';
import { runQueue } from './src/queue';

// The background service runs this, with or without a page.
AppRegistry.registerHeadlessTask('StashQueue', () => runQueue);

registerRootComponent(App);
