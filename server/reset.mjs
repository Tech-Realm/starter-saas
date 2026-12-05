// npm run reset: restore the local mock state to the demo seed.
import { reset, STATE_FILE } from './store.js';
reset();
console.log(`reset ${STATE_FILE}`);
