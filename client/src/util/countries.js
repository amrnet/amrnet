// Moved to shared/ so the ingestion engine validates against the same list
// the map draws from. Re-exported here because many components import it
// by this path.
export { default } from '../../../shared/countries.js';
