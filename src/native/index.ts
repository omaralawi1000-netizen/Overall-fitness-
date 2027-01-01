import './data/polyfills';
// before the app's own code, so a crash while it loads is written down
import { ProblemWatch } from './data/problems';
import { createElement } from 'react';
import { registerRootComponent } from 'expo';
import App from './App';

registerRootComponent(() => createElement(ProblemWatch, null, createElement(App)));
