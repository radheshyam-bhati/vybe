/**
 * React-facing facade over the E2EE stack (src/ee2e). Reuses the exact,
 * battle-tested X3DH + Double Ratchet implementation — no reimplementation.
 */
import { cryptoService } from '../ee2e/services/crypto.service.js';

export { cryptoService };
export default cryptoService;
