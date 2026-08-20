import { EntrainApp } from './app/app.js';

const root = document.querySelector<HTMLElement>('#app');
if (!root) throw new Error('Application root missing');

const app = new EntrainApp(root);
void app.start();
