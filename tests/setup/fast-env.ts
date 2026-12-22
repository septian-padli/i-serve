import './offline-ai';
import { clearFastTestEnvironment } from '../../scripts/test/fast-env';

// Fast tests load offline-ai for provider safety, but never start the SMTP stub
// or inherit database, storage, OAuth or other ambient application credentials.
clearFastTestEnvironment(process.env);
